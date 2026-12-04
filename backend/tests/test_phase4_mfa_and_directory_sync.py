import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.licensing import generate_license_token
from app.core.mfa import (
    build_otpauth_uri,
    consume_backup_code,
    current_totp_code,
    decrypt_secret,
    encrypt_secret,
    generate_backup_codes,
    generate_totp_secret,
    render_qr_svg_data_uri,
    verify_totp_code,
)
from app.core.security import decode_access_token
from app.main import app
from app.models.directory import DirectoryConfig
from app.models.organization import Organization
from app.models.user import User
from app.services.directory_sync_service import DirectorySyncService


client = TestClient(app)


def _provision_and_login(prefix: str):
    slug = f"{prefix}-{uuid.uuid4().hex[:8]}"
    admin_email = f"admin@{slug}.et"
    admin_pass = "AdminPass123!"
    prov = client.post(
        "/api/v1/organizations/provision",
        json={
            "organization_name": f"Org {slug}",
            "slug": slug,
            "admin_email": admin_email,
            "admin_password": admin_pass,
            "admin_full_name": "Org Admin",
            "max_users": 3,
        },
    )
    assert prov.status_code == 201, prov.text
    login = client.post("/api/v1/auth/login", json={"email": admin_email, "password": admin_pass})
    assert login.status_code == 200, login.text
    data = login.json()
    return {
        "org_id": prov.json()["organization_id"],
        "slug": slug,
        "email": admin_email,
        "password": admin_pass,
        "token": data["access_token"],
        "user_id": data["user"]["id"],
    }


def _cleanup_org(org_id: str):
    db = SessionLocal()
    try:
        org = db.query(Organization).filter(Organization.id == uuid.UUID(org_id)).first()
        if org:
            db.delete(org)
            db.commit()
    finally:
        db.close()


def test_totp_crypto_and_recovery_code_primitives():
    secret = generate_totp_secret()
    uri = build_otpauth_uri(secret, "staff@ethiooffice.et")
    assert f"secret={secret}" in uri
    assert render_qr_svg_data_uri(uri).startswith("data:image/svg+xml;base64,")

    code = current_totp_code(secret)
    assert verify_totp_code(secret, code) is True
    assert verify_totp_code(secret, "000000" if code != "000000" else "999999") is False

    enc = encrypt_secret(secret)
    assert enc != secret
    assert decrypt_secret(enc) == secret

    plain_codes, hashed_codes = generate_backup_codes(4)
    assert len(plain_codes) == 4
    ok, rem = consume_backup_code(plain_codes[0], hashed_codes)
    assert ok is True
    assert len(rem) == 3
    ok_again, _ = consume_backup_code(plain_codes[0], rem)
    assert ok_again is False


def test_mfa_enrollment_login_challenge_backup_codes_and_policy():
    ctx = _provision_and_login("mfa-test")
    headers = {"Authorization": f"Bearer {ctx['token']}"}
    try:
        # 1. Start MFA setup
        setup_res = client.post("/api/v1/auth/mfa/setup", headers=headers)
        assert setup_res.status_code == 200
        secret = setup_res.json()["secret"]
        assert setup_res.json()["qr_svg_data_uri"].startswith("data:image/svg+xml;base64,")

        # 2. Confirm with live TOTP code
        confirm_res = client.post(
            "/api/v1/auth/mfa/confirm",
            headers=headers,
            json={"code": current_totp_code(secret)},
        )
        assert confirm_res.status_code == 200
        recovery_codes = confirm_res.json()["recovery_codes"]
        assert len(recovery_codes) == 8

        # 3. Login without code triggers MFA_REQUIRED challenge (403)
        step1 = client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]})
        assert step1.status_code == 403
        detail = step1.json()["detail"]
        assert detail["code"] == "MFA_REQUIRED"
        mfa_token = detail["mfa_token"]

        # Ensure pre-auth challenge token cannot be abused as a Bearer access token
        assert decode_access_token(mfa_token) is None
        forged_call = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {mfa_token}"})
        assert forged_call.status_code == 401

        # 4. Complete challenge via /auth/mfa/verify using TOTP
        step2 = client.post(
            "/api/v1/auth/mfa/verify",
            json={"mfa_token": mfa_token, "code": current_totp_code(secret)},
        )
        assert step2.status_code == 200
        assert step2.json()["user"]["mfa_enabled"] is True

        # 5. Complete login using one-time backup recovery code
        step1b = client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]})
        mfa_token_b = step1b.json()["detail"]["mfa_token"]
        step2b = client.post(
            "/api/v1/auth/mfa/verify",
            json={"mfa_token": mfa_token_b, "code": recovery_codes[0]},
        )
        assert step2b.status_code == 200
        bearer_b = {"Authorization": f"Bearer {step2b.json()['access_token']}"}
        status_res = client.get("/api/v1/auth/mfa/status", headers=bearer_b)
        assert status_res.json()["backup_codes_remaining"] == 7

        # Reusing consumed backup code fails
        step1c = client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]})
        mfa_token_c = step1c.json()["detail"]["mfa_token"]
        reused = client.post(
            "/api/v1/auth/mfa/verify",
            json={"mfa_token": mfa_token_c, "code": recovery_codes[0]},
        )
        assert reused.status_code == 401

        # 6. Admin MFA enforcement prevents admin from disabling their own MFA
        pol_res = client.patch(
            "/api/v1/organizations/profile",
            headers=bearer_b,
            json={"mfa_enforced_for_admins": True},
        )
        assert pol_res.status_code == 200
        blocked_disable = client.post(
            "/api/v1/auth/mfa/disable",
            headers=bearer_b,
            json={"current_password": ctx["password"], "code": current_totp_code(secret)},
        )
        assert blocked_disable.status_code == 400

        # Clearing enforcement allows disabling MFA cleanly
        client.patch(
            "/api/v1/organizations/profile",
            headers=bearer_b,
            json={"mfa_enforced_for_admins": False},
        )
        ok_disable = client.post(
            "/api/v1/auth/mfa/disable",
            headers=bearer_b,
            json={"current_password": ctx["password"], "code": current_totp_code(secret)},
        )
        assert ok_disable.status_code == 200
    finally:
        _cleanup_org(ctx["org_id"])


def test_directory_sync_license_gating_and_user_department_sync(monkeypatch):
    ctx = _provision_and_login("ldap-test")
    headers = {"Authorization": f"Bearer {ctx['token']}"}
    try:
        # 1. Non-Enterprise tenant is blocked from configuring LDAP sync (403)
        denied = client.put(
            "/api/v1/directory/config",
            headers=headers,
            json={
                "enabled": True,
                "server_url": "ldaps://ad.company.et:636",
                "use_ssl": True,
                "base_dn": "DC=company,DC=et",
                "bind_dn": "CN=svc,DC=company,DC=et",
                "bind_password": "BindSecret123!",
            },
        )
        assert denied.status_code == 403

        # 2. Activate Enterprise license granting LDAP_AD_SYNC
        ent_key = generate_license_token(
            organization_slug=ctx["slug"],
            tier="ENTERPRISE",
            max_users=3,
            storage_limit_gb=500,
            features=["CORE_STORAGE", "LETTER_REGISTRY", "LDAP_AD_SYNC"],
            expires_at=datetime.now(timezone.utc) + timedelta(days=90),
        )
        act_res = client.post("/api/v1/licenses/activate", headers=headers, json={"license_key": ent_key})
        assert act_res.status_code == 200, act_res.text

        # 3. Save directory configuration (bind password stays encrypted & never echoed back)
        save_res = client.put(
            "/api/v1/directory/config",
            headers=headers,
            json={
                "enabled": True,
                "server_url": "ldaps://ad.company.et:636",
                "use_ssl": True,
                "base_dn": "DC=company,DC=et",
                "bind_dn": "CN=svc,DC=company,DC=et",
                "bind_password": "BindSecret123!",
                "default_role": "STAFF",
            },
        )
        assert save_res.status_code == 200, save_res.text
        cfg_json = save_res.json()
        assert cfg_json["licensed"] is True
        assert cfg_json["has_bind_password"] is True
        assert "BindSecret123!" not in str(cfg_json)

        # Mock LDAP query results (1 existing org has max_users=3, 1 admin already exists -> fits 2 more, 3rd hits seat limit)
        mock_entries = [
            {
                "dn": f"CN=Selam,{ctx['slug']}",
                "email": f"selam@{ctx['slug']}.et",
                "full_name": "Selam Tadesse",
                "department": "Legal Affairs",
            },
            {
                "dn": f"CN=Dawit,{ctx['slug']}",
                "email": f"dawit@{ctx['slug']}.et",
                "full_name": "Dawit Bekele",
                "department": "Legal Affairs",
            },
            {
                "dn": f"CN=Overflow,{ctx['slug']}",
                "email": f"overflow@{ctx['slug']}.et",
                "full_name": "Overflow User",
                "department": "Finance",
            },
        ]

        def fake_fetch(cfg_obj: DirectoryConfig, bind_pw: str | None):
            assert bind_pw == "BindSecret123!"
            return mock_entries

        monkeypatch.setattr(DirectorySyncService, "_fetch_ldap_entries", staticmethod(fake_fetch))

        # 4. Test connection
        test_res = client.post("/api/v1/directory/test-connection", headers=headers)
        assert test_res.status_code == 200
        assert test_res.json()["matched_entries"] == 3
        assert len(test_res.json()["sample_users"]) == 3

        # 5. Dry run previews without persisting
        dry_res = client.post("/api/v1/directory/sync", headers=headers, json={"dry_run": True})
        assert dry_res.status_code == 200
        assert dry_res.json()["created_count"] == 2
        assert dry_res.json()["skipped_count"] == 1

        # 6. Execute live sync -> creates 2 users + Legal Affairs department, respects max_users=3 on 3rd
        sync_res = client.post("/api/v1/directory/sync", headers=headers, json={"dry_run": False})
        assert sync_res.status_code == 200, sync_res.text
        body = sync_res.json()
        assert body["created_count"] == 2
        assert body["skipped_count"] == 1
        assert body["department_assignments"] == 2
        assert len(body["errors"]) == 1

        # Verify created employee & department membership via API
        users_res = client.get("/api/v1/auth/users", headers=headers)
        assert users_res.status_code == 200
        emails = {u["email"]: u for u in users_res.json()}
        assert f"selam@{ctx['slug']}.et" in emails
        assert emails[f"selam@{ctx['slug']}.et"]["departments"][0]["name"] == "Legal Affairs"
    finally:
        _cleanup_org(ctx["org_id"])
