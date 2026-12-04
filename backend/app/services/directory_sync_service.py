"""
Enterprise LDAP / Active Directory Synchronization Service (Capability.LDAP_AD_SYNC).
"""

import re
import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from ldap3 import ALL_ATTRIBUTES, Connection, Server, SUBTREE

from app.core.mfa import decrypt_secret, encrypt_secret
from app.core.security import get_password_hash
from app.models.audit import AuditAction, AuditLog
from app.models.department import Department, UserDepartment
from app.models.directory import DirectoryConfig
from app.models.organization import Organization
from app.models.user import User, UserRole
from app.schemas.directory import (
    DirectoryConfigResponse,
    DirectoryConfigUpsert,
    DirectorySampleUser,
    DirectorySyncResponse,
    DirectoryTestResponse,
)
from app.services.capability_service import (
    Capability,
    CapabilityService,
    FeatureNotLicensedError,
    SeatLimitExceededError,
)


class DirectoryConfigError(Exception):
    pass


class DirectoryConnectionError(Exception):
    pass


def _first_attr(entry_attrs: Dict[str, Any], attr_name: str) -> Optional[str]:
    val = entry_attrs.get(attr_name)
    if val is None:
        # Case-insensitive attribute fallback
        lowered = attr_name.lower()
        for k, v in entry_attrs.items():
            if k.lower() == lowered:
                val = v
                break
    if isinstance(val, list):
        val = val[0] if val else None
    if val is None:
        return None
    text = str(val).strip()
    return text or None


def _derive_department_code(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9]+", "", name.upper())
    return (cleaned[:12] or "DEPT").upper()


class DirectorySyncService:
    @classmethod
    def _ensure_licensed(cls, db: Session, org_id: uuid.UUID) -> None:
        if not CapabilityService.has_capability(db, org_id, Capability.LDAP_AD_SYNC):
            raise FeatureNotLicensedError(
                "LDAP / Active Directory synchronization requires an Enterprise license tier."
            )

    @classmethod
    def get_config(cls, db: Session, org_id: uuid.UUID) -> DirectoryConfigResponse:
        licensed = CapabilityService.has_capability(db, org_id, Capability.LDAP_AD_SYNC)
        cfg = db.query(DirectoryConfig).filter(DirectoryConfig.organization_id == org_id).first()
        if not cfg:
            return DirectoryConfigResponse(
                organization_id=org_id,
                configured=False,
                licensed=licensed,
            )
        return DirectoryConfigResponse(
            id=cfg.id,
            organization_id=cfg.organization_id,
            configured=True,
            enabled=cfg.enabled,
            server_url=cfg.server_url,
            use_ssl=cfg.use_ssl,
            base_dn=cfg.base_dn,
            bind_dn=cfg.bind_dn,
            has_bind_password=bool(cfg.bind_password_encrypted),
            user_search_filter=cfg.user_search_filter,
            email_attribute=cfg.email_attribute,
            name_attribute=cfg.name_attribute,
            department_attribute=cfg.department_attribute,
            default_role=cfg.default_role,
            last_sync_at=cfg.last_sync_at,
            last_sync_status=cfg.last_sync_status,
            last_sync_summary=cfg.last_sync_summary,
            licensed=licensed,
        )

    @classmethod
    def upsert_config(
        cls,
        db: Session,
        org_id: uuid.UUID,
        payload: DirectoryConfigUpsert,
        actor: User,
    ) -> DirectoryConfigResponse:
        cls._ensure_licensed(db, org_id)
        CapabilityService.verify_organization_write_access(db, org_id)

        role_upper = payload.default_role.strip().upper()
        if role_upper not in ("STAFF", "MANAGER"):
            raise DirectoryConfigError("Default synced role must be STAFF or MANAGER")

        cfg = db.query(DirectoryConfig).filter(DirectoryConfig.organization_id == org_id).first()
        if not cfg:
            cfg = DirectoryConfig(
                organization_id=org_id,
                server_url=payload.server_url.strip(),
                base_dn=payload.base_dn.strip(),
                bind_dn=payload.bind_dn.strip(),
            )
            db.add(cfg)

        cfg.enabled = payload.enabled
        cfg.server_url = payload.server_url.strip()
        cfg.use_ssl = payload.use_ssl
        cfg.base_dn = payload.base_dn.strip()
        cfg.bind_dn = payload.bind_dn.strip()
        if payload.bind_password is not None and payload.bind_password.strip():
            cfg.bind_password_encrypted = encrypt_secret(payload.bind_password)
        cfg.user_search_filter = payload.user_search_filter.strip()
        cfg.email_attribute = payload.email_attribute.strip()
        cfg.name_attribute = payload.name_attribute.strip()
        cfg.department_attribute = payload.department_attribute.strip()
        cfg.default_role = role_upper

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.CONFIG_CHANGE,
            target_type="DIRECTORY",
            target_name=cfg.server_url,
            details={"action": "DIRECTORY_CONFIG_UPDATED", "enabled": cfg.enabled, "base_dn": cfg.base_dn},
        )
        db.add(audit)
        db.commit()
        db.refresh(cfg)
        return cls.get_config(db, org_id)

    @classmethod
    def _fetch_ldap_entries(cls, cfg: DirectoryConfig, bind_password: Optional[str]) -> List[Dict[str, Any]]:
        """
        Connects to LDAP / Active Directory and returns normalized entry dicts:
        [{"dn": ..., "email": ..., "full_name": ..., "department": ...}, ...]
        """
        try:
            server = Server(cfg.server_url, use_ssl=cfg.use_ssl, connect_timeout=8)
            conn = Connection(
                server,
                user=cfg.bind_dn,
                password=bind_password,
                auto_bind=True,
                receive_timeout=12,
            )
        except Exception as exc:
            raise DirectoryConnectionError(f"Failed to bind to directory server '{cfg.server_url}': {exc}") from exc

        try:
            attrs = [cfg.email_attribute, cfg.name_attribute, cfg.department_attribute, "cn", "uid"]
            conn.search(
                search_base=cfg.base_dn,
                search_filter=cfg.user_search_filter,
                search_scope=SUBTREE,
                attributes=attrs or ALL_ATTRIBUTES,
            )
            results: List[Dict[str, Any]] = []
            for entry in conn.entries:
                attr_dict = entry.entry_attributes_as_dict
                email = _first_attr(attr_dict, cfg.email_attribute)
                if not email or "@" not in email:
                    continue
                full_name = (
                    _first_attr(attr_dict, cfg.name_attribute)
                    or _first_attr(attr_dict, "cn")
                    or email.split("@")[0]
                )
                dept = _first_attr(attr_dict, cfg.department_attribute)
                results.append(
                    {
                        "dn": str(entry.entry_dn),
                        "email": email.lower(),
                        "full_name": full_name,
                        "department": dept,
                    }
                )
            return results
        except Exception as exc:
            raise DirectoryConnectionError(f"LDAP directory search failed: {exc}") from exc
        finally:
            try:
                conn.unbind()
            except Exception:
                pass

    @classmethod
    def test_connection(cls, db: Session, org_id: uuid.UUID) -> DirectoryTestResponse:
        cls._ensure_licensed(db, org_id)
        cfg = db.query(DirectoryConfig).filter(DirectoryConfig.organization_id == org_id).first()
        if not cfg:
            raise DirectoryConfigError("Directory configuration has not been saved yet")

        bind_password = decrypt_secret(cfg.bind_password_encrypted) if cfg.bind_password_encrypted else None
        entries = cls._fetch_ldap_entries(cfg, bind_password)
        samples = [
            DirectorySampleUser(
                dn=item["dn"],
                email=item["email"],
                full_name=item["full_name"],
                department=item.get("department"),
            )
            for item in entries[:5]
        ]
        return DirectoryTestResponse(
            success=True,
            matched_entries=len(entries),
            message=f"Connected cleanly and discovered {len(entries)} directory account(s).",
            sample_users=samples,
        )

    @classmethod
    def sync_directory(
        cls,
        db: Session,
        org_id: uuid.UUID,
        actor: User,
        dry_run: bool = False,
    ) -> DirectorySyncResponse:
        cls._ensure_licensed(db, org_id)
        CapabilityService.verify_organization_write_access(db, org_id)

        cfg = db.query(DirectoryConfig).filter(DirectoryConfig.organization_id == org_id).first()
        if not cfg:
            raise DirectoryConfigError("Directory configuration has not been saved yet")
        if not cfg.enabled and not dry_run:
            raise DirectoryConfigError("Directory sync is currently disabled in organization settings")

        bind_password = decrypt_secret(cfg.bind_password_encrypted) if cfg.bind_password_encrypted else None
        entries = cls._fetch_ldap_entries(cfg, bind_password)

        org = db.query(Organization).filter(Organization.id == org_id).first()
        max_users = org.max_users if org else 50
        active_seats = db.query(User).filter(User.organization_id == org_id, User.is_active == True).count()

        created_count = 0
        updated_count = 0
        skipped_count = 0
        department_assignments = 0
        errors: List[str] = []

        role_enum = UserRole.MANAGER if cfg.default_role == "MANAGER" else UserRole.STAFF

        for item in entries:
            email = item["email"].lower().strip()
            full_name = item["full_name"].strip()
            dept_name = (item.get("department") or "").strip()
            dn = item["dn"]

            existing = db.query(User).filter(User.email == email).first()
            if existing and existing.organization_id != org_id:
                skipped_count += 1
                errors.append(f"Skipped '{email}': already registered under another organization")
                continue

            target_user: Optional[User] = existing
            if existing:
                changed = False
                if full_name and existing.full_name != full_name:
                    if not dry_run:
                        existing.full_name = full_name
                    changed = True
                if dn and existing.external_directory_dn != dn:
                    if not dry_run:
                        existing.external_directory_dn = dn
                    changed = True
                if changed:
                    updated_count += 1
                else:
                    skipped_count += 1
            else:
                if active_seats + created_count >= max_users:
                    skipped_count += 1
                    errors.append(f"Seat limit reached ({max_users}); skipped provisioning '{email}'")
                    continue
                created_count += 1
                if not dry_run:
                    target_user = User(
                        organization_id=org_id,
                        email=email,
                        full_name=full_name,
                        hashed_password=get_password_hash(secrets.token_urlsafe(24) + "A1!"),
                        role=role_enum,
                        is_active=True,
                        external_directory_dn=dn,
                    )
                    db.add(target_user)
                    db.flush()

            if dept_name and not dry_run and target_user is not None:
                dept = (
                    db.query(Department)
                    .filter(Department.organization_id == org_id, Department.name == dept_name)
                    .first()
                )
                if not dept:
                    base_code = _derive_department_code(dept_name)
                    code_candidate = base_code
                    suffix = 1
                    while (
                        db.query(Department)
                        .filter(Department.organization_id == org_id, Department.code == code_candidate)
                        .first()
                        is not None
                    ):
                        suffix += 1
                        code_candidate = f"{base_code[:10]}{suffix}"
                    dept = Department(
                        organization_id=org_id,
                        name=dept_name[:100],
                        code=code_candidate,
                        description="Auto-provisioned via Directory Sync",
                    )
                    db.add(dept)
                    db.flush()

                membership = (
                    db.query(UserDepartment)
                    .filter(
                        UserDepartment.user_id == target_user.id,
                        UserDepartment.department_id == dept.id,
                    )
                    .first()
                )
                if not membership:
                    db.add(
                        UserDepartment(
                            user_id=target_user.id,
                            department_id=dept.id,
                            is_department_lead=False,
                        )
                    )
                    department_assignments += 1

        now = datetime.now(timezone.utc)
        summary = (
            f"Matched {len(entries)}: {created_count} created, {updated_count} updated, "
            f"{skipped_count} skipped, {department_assignments} department links"
        )
        status_label = "DRY_RUN" if dry_run else ("PARTIAL" if errors else "SUCCESS")

        if not dry_run:
            cfg.last_sync_at = now
            cfg.last_sync_status = status_label
            cfg.last_sync_summary = summary
            audit = AuditLog(
                organization_id=org_id,
                user_id=actor.id,
                action=AuditAction.USER_CREATE if created_count > 0 else AuditAction.CONFIG_CHANGE,
                target_type="DIRECTORY",
                target_name=cfg.server_url,
                details={
                    "action": "DIRECTORY_SYNC_EXECUTED",
                    "matched_entries": len(entries),
                    "created_count": created_count,
                    "updated_count": updated_count,
                    "skipped_count": skipped_count,
                    "department_assignments": department_assignments,
                    "error_count": len(errors),
                },
            )
            db.add(audit)
            db.commit()

        return DirectorySyncResponse(
            dry_run=dry_run,
            status=status_label,
            matched_entries=len(entries),
            created_count=created_count,
            updated_count=updated_count,
            skipped_count=skipped_count,
            department_assignments=department_assignments,
            errors=errors,
            synced_at=now,
        )
