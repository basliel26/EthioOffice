import re
import uuid
import secrets
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Tuple, Optional, List
from sqlalchemy.orm import Session, joinedload
from app.core.config import settings
from app.core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    create_mfa_challenge_token,
    decode_mfa_challenge_token,
)
from app.core.mfa import (
    build_otpauth_uri,
    consume_backup_code,
    decrypt_secret,
    encrypt_secret,
    generate_backup_codes,
    generate_totp_secret,
    render_qr_svg_data_uri,
    verify_totp_code,
)
from app.models.user import User, UserRole
from app.models.department import UserDepartment
from app.models.user_session import UserSession
from app.models.audit import AuditLog, AuditAction

REFRESH_TOKEN_EXPIRE_DAYS = 30
DUMMY_BCRYPT_HASH = "$2b$12$e8xL27K/G6s7m71vU.8U1u777777777777777777777777777777."


class PasswordValidationError(Exception):
    pass


class AuthenticationError(Exception):
    pass


class TokenInvalidError(Exception):
    pass


class AccountLockedError(Exception):
    pass


class IPAccessRestrictedError(Exception):
    pass


class MFARequiredError(Exception):
    def __init__(self, mfa_token: str, message: str = "Two-factor authentication code required"):
        self.mfa_token = mfa_token
        super().__init__(message)


class IAMService:
    @staticmethod
    def validate_password_strength(password: str) -> None:
        """
        Enforces corporate password strength rules:
        - At least 8 characters
        - At least one letter and at least one number
        """
        if len(password) < 8:
            raise PasswordValidationError("የይለፍ ቃል ቢያንስ 8 ፊደላት ወይም ቁጥሮች መሆን አለበት (Password must be at least 8 characters)")
        if not re.search(r"[A-Za-z]", password):
            raise PasswordValidationError("የይለፍ ቃል ቢያንስ አንድ ፊደል ማካተት አለበት (Password must contain at least one letter)")
        if not re.search(r"\d", password):
            raise PasswordValidationError("የይለፍ ቃል ቢያንስ አንድ ቁጥር ማካተት አለበት (Password must contain at least one digit)")

    @staticmethod
    def _hash_token(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @staticmethod
    def _record_auth_audit(
        db: Session,
        user: User,
        action: AuditAction,
        client_ip: Optional[str],
        user_agent: Optional[str],
        severity: str,
        status: str,
        details: Optional[dict] = None,
    ) -> None:
        db.add(
            AuditLog(
                organization_id=user.organization_id,
                user_id=user.id,
                action=action,
                target_type="USER",
                target_id=user.id,
                target_name=user.full_name,
                ip_address=client_ip,
                user_agent=user_agent[:255] if user_agent else None,
                severity=severity,
                status=status,
                details=details,
            )
        )

    @classmethod
    def _issue_session_tokens(
        cls,
        db: Session,
        user: User,
        client_ip: Optional[str] = None,
        user_agent: Optional[str] = None,
        extra_audit_details: Optional[dict] = None,
    ) -> Tuple[User, str, str]:
        raw_refresh_token = secrets.token_urlsafe(32)
        token_hash = cls._hash_token(raw_refresh_token)

        session = UserSession(
            user_id=user.id,
            token_hash=token_hash,
            client_ip=client_ip,
            user_agent=user_agent,
            expires_at=datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        )
        db.add(session)

        details = {"user_agent": user_agent[:128] if user_agent else None}
        if extra_audit_details:
            details.update(extra_audit_details)

        cls._record_auth_audit(
            db=db,
            user=user,
            action=AuditAction.LOGIN,
            client_ip=client_ip,
            user_agent=user_agent,
            severity="INFO",
            status="SUCCESS",
            details=details,
        )
        db.commit()

        access_token = create_access_token(
            subject=user.id,
            organization_id=user.organization_id,
            role=user.role.value if hasattr(user.role, "value") else str(user.role),
        )
        return user, access_token, raw_refresh_token

    @classmethod
    def _verify_user_mfa_code(cls, db: Session, user: User, code: str) -> bool:
        if not user.mfa_enabled or not user.mfa_secret_encrypted:
            return False
        secret = decrypt_secret(user.mfa_secret_encrypted)
        if verify_totp_code(secret, code):
            return True
        matched_backup, remaining_hashes = consume_backup_code(code, user.mfa_backup_codes_hashes)
        if matched_backup:
            user.mfa_backup_codes_hashes = remaining_hashes
            db.flush()
            return True
        return False

    @classmethod
    def authenticate(
        cls,
        db: Session,
        email: str,
        password: str,
        client_ip: Optional[str] = None,
        user_agent: Optional[str] = None,
        mfa_code: Optional[str] = None,
    ) -> Tuple[User, str, str]:
        """
        Authenticates an employee with timing-attack prevention, issues a short-lived
        JWT access token and a cryptographically secure 30-day refresh token.
        """
        clean_email = email.lower().strip()
        user = db.query(User).filter(User.email == clean_email).first()

        # Enterprise Brute-Force Defense: Check if account is temporarily locked
        if user and user.is_locked:
            now = datetime.now(timezone.utc)
            locked_dt = user.locked_until if user.locked_until.tzinfo else user.locked_until.replace(tzinfo=timezone.utc)
            remaining_secs = max(1, int((locked_dt - now).total_seconds()))
            remaining_mins = max(1, (remaining_secs + 59) // 60)
            cls._record_auth_audit(
                db=db,
                user=user,
                action=AuditAction.LOGIN,
                client_ip=client_ip,
                user_agent=user_agent,
                severity="WARNING",
                status="DENIED",
                details={"reason": "Account temporarily locked"},
            )
            db.commit()
            raise AccountLockedError(
                f"ተደጋጋሚ የተሳሳተ ሙከራ በማድረጉ ይህ አካውንት ለ{remaining_mins} ደቂቃዎች ታግዷል "
                f"(Account temporarily locked due to 5 consecutive failed login attempts. Try again in {remaining_mins} minutes or contact your administrator)"
            )

        # Timing attack mitigation: always execute bcrypt check even if user doesn't exist
        password_to_check = user.hashed_password if user else DUMMY_BCRYPT_HASH
        is_valid = verify_password(password, password_to_check)

        if not user or not is_valid:
            if user:
                user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
                if user.failed_login_attempts >= 5:
                    user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=15)
                    cls._record_auth_audit(
                        db=db,
                        user=user,
                        action=AuditAction.LOGIN,
                        client_ip=client_ip,
                        user_agent=user_agent,
                        severity="CRITICAL",
                        status="FAILED",
                        details={
                            "action": "ACCOUNT_LOCKED_BRUTE_FORCE",
                            "failed_attempts": user.failed_login_attempts,
                        },
                    )
                    db.commit()
                    raise AccountLockedError(
                        "የይለፍ ቃል 5 ጊዜ ተሳስቷል፤ አካውንቱ ለ15 ደቂቃዎች ታግዷል (Account locked for 15 minutes due to 5 consecutive failed login attempts)"
                    )
                else:
                    attempts_left = 5 - user.failed_login_attempts
                    cls._record_auth_audit(
                        db=db,
                        user=user,
                        action=AuditAction.LOGIN,
                        client_ip=client_ip,
                        user_agent=user_agent,
                        severity="WARNING",
                        status="FAILED",
                        details={
                            "reason": "Invalid credentials",
                            "failed_attempts": user.failed_login_attempts,
                        },
                    )
                    db.commit()
                    raise AuthenticationError(
                        f"የተሳሳተ ኢሜይል ወይም የይለፍ ቃል ({attempts_left} ሙከራዎች ቀርተዋል) "
                        f"(Incorrect email or password. {attempts_left} attempts remaining before account lockout)"
                    )
            raise AuthenticationError("የተሳሳተ ኢሜይል ወይም የይለፍ ቃል (Incorrect email or password)")

        if not user.is_active:
            cls._record_auth_audit(
                db=db,
                user=user,
                action=AuditAction.LOGIN,
                client_ip=client_ip,
                user_agent=user_agent,
                severity="WARNING",
                status="DENIED",
                details={"reason": "Account deactivated"},
            )
            db.commit()
            raise AuthenticationError("ይህ የተጠቃሚ አካውንት ተዘግቷል (User account is deactivated)")

        # Enterprise Security: Corporate IP / CIDR Subnet Whitelist
        if client_ip and hasattr(user.organization, "allowed_ip_ranges") and user.organization.allowed_ip_ranges:
            import ipaddress
            allowed_raw = [t.strip() for t in user.organization.allowed_ip_ranges.split(",") if t.strip()]
            allowed_subnets = []
            for item in allowed_raw:
                try:
                    allowed_subnets.append(ipaddress.ip_network(item, strict=False))
                except ValueError:
                    pass
            
            if allowed_subnets:
                ip_to_check = "127.0.0.1" if client_ip.lower() == "testclient" else client_ip.strip()
                try:
                    ip_obj = ipaddress.ip_address(ip_to_check)
                    is_ip_allowed = any(ip_obj in subnet for subnet in allowed_subnets)
                    if not is_ip_allowed:
                        cls._record_auth_audit(
                            db=db,
                            user=user,
                            action=AuditAction.PERMISSION_DENIED,
                            client_ip=client_ip,
                            user_agent=user_agent,
                            severity="CRITICAL",
                            status="DENIED",
                            details={"reason": "IP not in authorized corporate subnets"},
                        )
                        db.commit()
                        raise IPAccessRestrictedError(
                            f"ከዚህ የኢንተርኔት አድራሻ ({client_ip}) መግባት አልተፈቀደም (Login from IP '{client_ip}' is blocked. Access is restricted to authorized corporate subnets)"
                        )
                except ValueError:
                    cls._record_auth_audit(
                        db=db,
                        user=user,
                        action=AuditAction.PERMISSION_DENIED,
                        client_ip=client_ip,
                        user_agent=user_agent,
                        severity="CRITICAL",
                        status="DENIED",
                        details={"reason": "Unparseable client IP"},
                    )
                    db.commit()
                    raise IPAccessRestrictedError(
                        f"ትክክለኛ ያልሆነ የኢንተርኔት አድራሻ ({client_ip}) (Unparseable client IP '{client_ip}')"
                    )

        # Reset failed attempts on successful login
        if user.failed_login_attempts > 0 or user.locked_until is not None:
            user.failed_login_attempts = 0
            user.locked_until = None

        # Enterprise Multi-Tenant Status Check: Verify organization is not suspended
        if hasattr(user.organization, "status") and str(user.organization.status.value if hasattr(user.organization.status, "value") else user.organization.status) == "SUSPENDED":
            raise AuthenticationError("የድርጅቱ አገልግሎት ለጊዜው ታግዷል፤ እባክዎ የስርዓት አስተዳዳሪውን ያነጋግሩ (Organization subscription is suspended. Please contact your administrator)")

        # Enterprise Multi-Factor Authentication check
        if user.mfa_enabled and user.mfa_secret_encrypted:
            if mfa_code and mfa_code.strip():
                if not cls._verify_user_mfa_code(db, user, mfa_code):
                    cls._record_auth_audit(
                        db=db,
                        user=user,
                        action=AuditAction.LOGIN,
                        client_ip=client_ip,
                        user_agent=user_agent,
                        severity="WARNING",
                        status="FAILED",
                        details={"reason": "Invalid MFA verification code"},
                    )
                    db.commit()
                    raise AuthenticationError("Invalid two-factor authentication code")
                return cls._issue_session_tokens(
                    db=db,
                    user=user,
                    client_ip=client_ip,
                    user_agent=user_agent,
                    extra_audit_details={"mfa_verified": True},
                )

            db.commit()
            challenge_token = create_mfa_challenge_token(user.id, user.organization_id)
            raise MFARequiredError(mfa_token=challenge_token)

        return cls._issue_session_tokens(
            db=db,
            user=user,
            client_ip=client_ip,
            user_agent=user_agent,
        )

    @classmethod
    def rotate_refresh_token(
        cls,
        db: Session,
        refresh_token: str,
        client_ip: Optional[str] = None,
        user_agent: Optional[str] = None
    ) -> Tuple[str, str]:
        """
        Rotates the refresh token: revokes the previous session and creates a fresh session.
        Prevents replay attacks.
        """
        token_hash = cls._hash_token(refresh_token)
        now = datetime.now(timezone.utc)

        session = db.query(UserSession).filter(
            UserSession.token_hash == token_hash,
            UserSession.is_revoked == False,
            UserSession.expires_at > now
        ).first()

        if not session:
            raise TokenInvalidError("የማይታወቅ ወይም ጊዜው ያለፈበት የመታደሻ ቶከን (Invalid or expired refresh token)")

        user = db.query(User).filter(User.id == session.user_id, User.is_active == True).first()
        if not user:
            raise TokenInvalidError("ተጠቃሚው አልተገኘም (User not found or inactive)")

        # Revoke old session (Rotation)
        session.is_revoked = True

        # Issue new refresh token
        new_raw_token = secrets.token_urlsafe(32)
        new_session = UserSession(
            user_id=user.id,
            token_hash=cls._hash_token(new_raw_token),
            client_ip=client_ip or session.client_ip,
            user_agent=user_agent or session.user_agent,
            expires_at=now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        )
        db.add(new_session)
        db.commit()

        new_access_token = create_access_token(
            subject=user.id,
            organization_id=user.organization_id,
            role=user.role.value if hasattr(user.role, "value") else str(user.role)
        )

        return new_access_token, new_raw_token

    @classmethod
    def revoke_session(cls, db: Session, user_id: uuid.UUID, session_id: uuid.UUID) -> bool:
        session = db.query(UserSession).filter(
            UserSession.id == session_id,
            UserSession.user_id == user_id
        ).first()
        if session:
            session.is_revoked = True
            db.commit()
            return True
        return False

    @classmethod
    def revoke_all_sessions(cls, db: Session, user_id: uuid.UUID) -> int:
        count = db.query(UserSession).filter(
            UserSession.user_id == user_id,
            UserSession.is_revoked == False
        ).update({"is_revoked": True})
        db.commit()
        return count

    @classmethod
    def list_active_sessions(cls, db: Session, user_id: uuid.UUID) -> List[UserSession]:
        now = datetime.now(timezone.utc)
        return db.query(UserSession).filter(
            UserSession.user_id == user_id,
            UserSession.is_revoked == False,
            UserSession.expires_at > now
        ).order_by(UserSession.last_active_at.desc()).all()

    @classmethod
    def change_password(
        cls,
        db: Session,
        user: User,
        current_password: str,
        new_password: str
    ) -> bool:
        """
        Validates existing password, checks strength of new password, updates hash,
        and revokes all active sessions to secure the account.
        """
        if not verify_password(current_password, user.hashed_password):
            raise AuthenticationError("የአሁኑ የይለፍ ቃል የተሳሳተ ነው (Current password is incorrect)")

        cls.validate_password_strength(new_password)

        user.hashed_password = get_password_hash(new_password)
        cls.revoke_all_sessions(db, user.id)
        db.commit()
        return True

    @classmethod
    def create_user(
        cls,
        db: Session,
        org_id: uuid.UUID,
        email: str,
        password: str,
        full_name: str,
        role: UserRole = UserRole.STAFF,
        actor: Optional[User] = None
    ) -> User:
        """
        Provisions a new employee account under the organization.
        Enforces Module 3 seat limits: blocks creation if active seats reached licensed capacity.
        """
        clean_email = email.lower().strip()
        
        # Check uniqueness
        existing = db.query(User).filter(User.email == clean_email).first()
        if existing:
            raise AuthenticationError("ይህ ኢሜይል አስቀድሞ ተመዝግቧል (Email is already registered)")

        # Validate password strength
        cls.validate_password_strength(password)

        # Enforce write access (license expiry lockdown) and seat limits
        from app.services.capability_service import CapabilityService
        CapabilityService.verify_organization_write_access(db, org_id)
        CapabilityService.enforce_seat_limit(db, org_id)

        # Create user
        new_user = User(
            organization_id=org_id,
            email=clean_email,
            full_name=full_name.strip(),
            hashed_password=get_password_hash(password),
            role=role,
            is_active=True,
        )
        db.add(new_user)
        db.flush()

        if actor:
            audit = AuditLog(
                organization_id=org_id,
                user_id=actor.id,
                action=AuditAction.LOGIN,
                target_type="USER",
                target_id=new_user.id,
                target_name=new_user.full_name,
                details={"action": "USER_PROVISIONED", "email": new_user.email, "role": str(role)}
            )
            db.add(audit)

        db.commit()
        db.refresh(new_user)
        return new_user

    @classmethod
    def unlock_user_account(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        actor: User
    ) -> bool:
        """
        Manually unlocks an employee's account after lockout.
        Restricted to Organization Administrators or Superusers.
        """
        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("ተጠቃሚው አልተገኘም (User not found)")

        user.failed_login_attempts = 0
        user.locked_until = None

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.LOGIN,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "ACCOUNT_UNLOCKED_BY_ADMIN", "unlocked_user": user.email}
        )
        db.add(audit)
        db.commit()
        return True

    @classmethod
    def update_profile(
        cls,
        db: Session,
        user: User,
        full_name: Optional[str] = None,
        phone_number: Optional[str] = None,
        avatar_url: Optional[str] = None,
    ) -> User:
        """
        Updates an employee's personal profile information.
        """
        if full_name is not None:
            clean_name = full_name.strip()
            if not clean_name:
                raise ValueError("ስም ባዶ መሆን አይችልም (Full name cannot be empty)")
            user.full_name = clean_name

        if phone_number is not None:
            user.phone_number = phone_number.strip() if phone_number.strip() else None

        if avatar_url is not None:
            user.avatar_url = avatar_url.strip() if avatar_url.strip() else None

        audit = AuditLog(
            organization_id=user.organization_id,
            user_id=user.id,
            action=AuditAction.CONFIG_CHANGE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "PROFILE_UPDATED"}
        )
        db.add(audit)
        db.commit()
        db.refresh(user)
        return user

    @classmethod
    def change_password(
        cls,
        db: Session,
        user: User,
        current_password: str,
        new_password: str,
    ) -> bool:
        """
        Self-service password change: validates current password, validates new password complexity,
        updates hash, and revokes all active sessions for security.
        """
        if not verify_password(current_password, user.hashed_password):
            raise AuthenticationError("የአሁኑ የይለፍ ቃል የተሳሳተ ነው (Current password is incorrect)")

        cls.validate_password_strength(new_password)

        if verify_password(new_password, user.hashed_password):
            raise PasswordValidationError("አዲሱ የይለፍ ቃል ከአሮጌው ጋር ተመሳሳይ መሆን አይችልም (New password cannot be the same as current password)")

        user.hashed_password = get_password_hash(new_password)

        # Revoke all active sessions
        db.query(UserSession).filter(UserSession.user_id == user.id).delete()

        audit = AuditLog(
            organization_id=user.organization_id,
            user_id=user.id,
            action=AuditAction.LOGIN,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "PASSWORD_CHANGED"}
        )
        db.add(audit)
        db.commit()
        return True

    @classmethod
    def admin_reset_password(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        new_password: str,
        actor: User,
    ) -> bool:
        """
        Administrative password reset: resets employee password, clears lockouts, and revokes sessions.
        """
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("ይህን እርምጃ ለመፈጸም የአስተዳዳሪ ፈቃድ ያስፈልጋል (Admin privileges required)")

        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("ተጠቃሚው አልተገኘም (User not found)")

        cls.validate_password_strength(new_password)
        user.hashed_password = get_password_hash(new_password)
        user.failed_login_attempts = 0
        user.locked_until = None

        db.query(UserSession).filter(UserSession.user_id == user.id).delete()

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.LOGIN,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "PASSWORD_RESET_BY_ADMIN", "target_email": user.email}
        )
        db.add(audit)
        db.commit()
        return True

    @classmethod
    def lock_user_account(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        actor: User,
        lock_duration_hours: Optional[int] = None,
        reason: Optional[str] = None,
    ) -> bool:
        """
        Administrative account lock: prevents employee login and terminates active sessions.
        """
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("ይህን እርምጃ ለመፈጸም የአስተዳዳሪ ፈቃድ ያስፈልጋል (Admin privileges required)")

        if user_id == actor.id:
            raise AuthenticationError("የራስዎን አካውንት ማገድ አይችሉም (Cannot lock your own account)")

        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("ተጠቃሚው አልተገኘም (User not found)")

        if user.is_superuser and not actor.is_superuser:
            raise AuthenticationError("የስርዓት አስተዳዳሪን ማገድ አይቻልም (Cannot lock a Super Admin)")

        now = datetime.now(timezone.utc)
        if lock_duration_hours:
            user.locked_until = now + timedelta(hours=lock_duration_hours)
        else:
            # Indefinite lock (100 years)
            user.locked_until = now + timedelta(days=36500)

        # Terminate active sessions immediately
        db.query(UserSession).filter(UserSession.user_id == user.id).delete()

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.LOGIN,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={
                "action": "ACCOUNT_LOCKED_BY_ADMIN",
                "target_email": user.email,
                "reason": reason or "Administrative suspension",
                "locked_until": str(user.locked_until),
            }
        )
        db.add(audit)
        db.commit()
        return True

    @classmethod
    def list_users(cls, db: Session, org_id: uuid.UUID) -> List[User]:
        """
        List all users belonging to an organization, ordered alphabetically.
        """
        return (
            db.query(User)
            .options(
                joinedload(User.organization),
                joinedload(User.departments).joinedload(UserDepartment.department),
            )
            .filter(User.organization_id == org_id)
            .order_by(User.full_name.asc())
            .all()
        )

    @classmethod
    def update_user_role(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        new_role: UserRole,
        actor: User,
    ) -> User:
        """
        Update an employee's organizational role (STAFF, MANAGER, ADMIN).
        """
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("Admin privileges required")

        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("User not found")

        if user.id == actor.id and new_role != user.role:
            raise AuthenticationError("Cannot change your own role")

        if user.is_superuser and not actor.is_superuser:
            raise AuthenticationError("Cannot modify a Super Admin")

        if new_role == UserRole.SUPER_ADMIN and not actor.is_superuser:
            raise AuthenticationError("Cannot assign Super Admin role")

        old_role = user.role.value if hasattr(user.role, "value") else str(user.role)
        user.role = new_role

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.USER_UPDATE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={
                "action": "USER_ROLE_UPDATED",
                "target_email": user.email,
                "old_role": old_role,
                "new_role": new_role.value,
            },
        )
        db.add(audit)
        db.commit()
        db.refresh(user)
        return user

    @classmethod
    def admin_update_user(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        actor: User,
        full_name: Optional[str] = None,
        phone_number: Optional[str] = None,
        is_active: Optional[bool] = None,
        fields_set: Optional[set] = None,
    ) -> User:
        """
        Administrative update of an employee's name, contact phone, or active status.
        Deactivating an employee terminates active refresh sessions immediately.
        """
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("Admin privileges required")

        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("User not found")

        if user.is_superuser and not actor.is_superuser:
            raise AuthenticationError("Cannot modify a Super Admin")

        provided = fields_set or set()
        changes = {}

        if "full_name" in provided and full_name is not None:
            clean_name = full_name.strip()
            if len(clean_name) < 2:
                raise AuthenticationError("Full name must be at least 2 characters")
            if clean_name != user.full_name:
                changes["full_name"] = {"old": user.full_name, "new": clean_name}
                user.full_name = clean_name

        if "phone_number" in provided:
            clean_phone = phone_number.strip() if phone_number else None
            if clean_phone != user.phone_number:
                changes["phone_number"] = {"old": user.phone_number, "new": clean_phone}
                user.phone_number = clean_phone

        if "is_active" in provided and is_active is not None:
            if user.id == actor.id and not is_active:
                raise AuthenticationError("Cannot deactivate your own account")
            if is_active != user.is_active:
                changes["is_active"] = {"old": user.is_active, "new": is_active}
                user.is_active = is_active
                if not is_active:
                    db.query(UserSession).filter(UserSession.user_id == user.id).delete()

        if changes:
            audit = AuditLog(
                organization_id=org_id,
                user_id=actor.id,
                action=AuditAction.USER_UPDATE,
                target_type="USER",
                target_id=user.id,
                target_name=user.full_name,
                details={
                    "action": "USER_UPDATED_BY_ADMIN",
                    "target_email": user.email,
                    "changes": changes,
                },
            )
            db.add(audit)
            db.commit()
            db.refresh(user)

        return user

    @classmethod
    def admin_list_user_sessions(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        actor: User,
    ) -> List[UserSession]:
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("Admin privileges required")
        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("User not found")
        return cls.list_active_sessions(db, user.id)

    @classmethod
    def admin_revoke_user_session(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        actor: User,
    ) -> bool:
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("Admin privileges required")
        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("User not found")
        return cls.revoke_session(db, user.id, session_id)

    @classmethod
    def verify_mfa_challenge(
        cls,
        db: Session,
        mfa_token: str,
        code: str,
        client_ip: Optional[str] = None,
        user_agent: Optional[str] = None,
    ) -> Tuple[User, str, str]:
        payload = decode_mfa_challenge_token(mfa_token)
        if not payload:
            raise TokenInvalidError("MFA challenge token is invalid or expired")

        try:
            user_id = uuid.UUID(payload["sub"])
        except Exception:
            raise TokenInvalidError("Malformed MFA challenge subject")

        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            raise AuthenticationError("User account is inactive or not found")
        if user.is_locked:
            raise AccountLockedError("User account is temporarily locked")
        if not user.mfa_enabled or not user.mfa_secret_encrypted:
            raise AuthenticationError("Two-factor authentication is not active for this account")

        if not cls._verify_user_mfa_code(db, user, code):
            cls._record_auth_audit(
                db=db,
                user=user,
                action=AuditAction.LOGIN,
                client_ip=client_ip,
                user_agent=user_agent,
                severity="WARNING",
                status="FAILED",
                details={"reason": "Invalid MFA verification code"},
            )
            db.commit()
            raise AuthenticationError("Invalid authenticator or recovery code")

        return cls._issue_session_tokens(
            db=db,
            user=user,
            client_ip=client_ip,
            user_agent=user_agent,
            extra_audit_details={"mfa_verified": True},
        )

    @classmethod
    def begin_mfa_setup(cls, db: Session, user: User) -> dict:
        secret = generate_totp_secret()
        user.mfa_pending_secret_encrypted = encrypt_secret(secret)
        db.commit()

        otpauth_uri = build_otpauth_uri(secret, user.email)
        return {
            "secret": secret,
            "otpauth_uri": otpauth_uri,
            "qr_svg_data_uri": render_qr_svg_data_uri(otpauth_uri),
        }

    @classmethod
    def confirm_mfa_setup(cls, db: Session, user: User, code: str) -> List[str]:
        if not user.mfa_pending_secret_encrypted:
            raise AuthenticationError("No pending MFA setup found. Start setup again.")

        secret = decrypt_secret(user.mfa_pending_secret_encrypted)
        if not verify_totp_code(secret, code):
            raise AuthenticationError("Invalid authenticator code. Verify your device clock and try again.")

        plaintext_codes, code_hashes = generate_backup_codes(8)
        user.mfa_secret_encrypted = user.mfa_pending_secret_encrypted
        user.mfa_pending_secret_encrypted = None
        user.mfa_enabled = True
        user.mfa_enrolled_at = datetime.now(timezone.utc)
        user.mfa_backup_codes_hashes = code_hashes

        audit = AuditLog(
            organization_id=user.organization_id,
            user_id=user.id,
            action=AuditAction.CONFIG_CHANGE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "MFA_ENABLED"},
        )
        db.add(audit)
        db.commit()
        return plaintext_codes

    @classmethod
    def disable_mfa(cls, db: Session, user: User, current_password: str, code: str) -> None:
        if not verify_password(current_password, user.hashed_password):
            raise AuthenticationError("Current password is incorrect")
        if user.is_admin and getattr(user.organization, "mfa_enforced_for_admins", False):
            raise AuthenticationError(
                "Two-factor authentication is mandatory for administrators by organization policy"
            )
        if not cls._verify_user_mfa_code(db, user, code):
            raise AuthenticationError("Invalid authenticator or recovery code")

        user.mfa_enabled = False
        user.mfa_secret_encrypted = None
        user.mfa_pending_secret_encrypted = None
        user.mfa_backup_codes_hashes = None
        user.mfa_enrolled_at = None

        audit = AuditLog(
            organization_id=user.organization_id,
            user_id=user.id,
            action=AuditAction.CONFIG_CHANGE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "MFA_DISABLED"},
        )
        db.add(audit)
        db.commit()

    @classmethod
    def regenerate_backup_codes(cls, db: Session, user: User, current_password: str, code: str) -> List[str]:
        if not verify_password(current_password, user.hashed_password):
            raise AuthenticationError("Current password is incorrect")
        if not user.mfa_enabled or not user.mfa_secret_encrypted:
            raise AuthenticationError("Two-factor authentication is not enabled")
        secret = decrypt_secret(user.mfa_secret_encrypted)
        if not verify_totp_code(secret, code):
            raise AuthenticationError("Invalid 6-digit authenticator code")

        plaintext_codes, code_hashes = generate_backup_codes(8)
        user.mfa_backup_codes_hashes = code_hashes
        audit = AuditLog(
            organization_id=user.organization_id,
            user_id=user.id,
            action=AuditAction.CONFIG_CHANGE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "MFA_BACKUP_CODES_REGENERATED"},
        )
        db.add(audit)
        db.commit()
        return plaintext_codes

    @classmethod
    def admin_reset_user_mfa(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        actor: User,
    ) -> bool:
        if not (actor.is_admin or actor.is_superuser):
            raise AuthenticationError("Admin privileges required")
        user = db.query(User).filter(User.id == user_id, User.organization_id == org_id).first()
        if not user:
            raise AuthenticationError("User not found")
        if user.is_superuser and not actor.is_superuser:
            raise AuthenticationError("Cannot reset MFA for a Super Admin")

        user.mfa_enabled = False
        user.mfa_secret_encrypted = None
        user.mfa_pending_secret_encrypted = None
        user.mfa_backup_codes_hashes = None
        user.mfa_enrolled_at = None
        db.query(UserSession).filter(UserSession.user_id == user.id).delete()

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.USER_UPDATE,
            target_type="USER",
            target_id=user.id,
            target_name=user.full_name,
            details={"action": "MFA_RESET_BY_ADMIN", "target_email": user.email},
        )
        db.add(audit)
        db.commit()
        return True

