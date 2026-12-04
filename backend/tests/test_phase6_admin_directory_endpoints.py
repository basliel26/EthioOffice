import uuid

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.file import DriveType, FileItem
from app.models.organization import Organization


client = TestClient(app)


def _provision_admin(prefix: str):
    slug = f"{prefix}-{uuid.uuid4().hex[:8]}"
    admin_email = f"admin@{slug}.et"
    admin_pass = "AdminPass123!"
    prov = client.post(
        "/api/v1/organizations/provision",
        json={
            "organization_name": f"AdminSuite {slug}",
            "slug": slug,
            "admin_email": admin_email,
            "admin_password": admin_pass,
            "admin_full_name": "Org Admin",
            "max_users": 10,
            "storage_limit_gb": 5.0,
        },
    )
    assert prov.status_code == 201, prov.text
    login = client.post("/api/v1/auth/login", json={"email": admin_email, "password": admin_pass})
    assert login.status_code == 200
    return {
        "org_id": prov.json()["organization_id"],
        "admin_user_id": prov.json()["admin_user_id"],
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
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


def test_admin_user_directory_edit_role_deactivation_and_session_revoke():
    ctx = _provision_admin("phase6-users")
    headers = ctx["headers"]
    try:
        # 1. Create a staff employee
        emp_email = f"staff.{uuid.uuid4().hex[:6]}@example.et"
        emp_pass = "StaffPass123!"
        create_res = client.post(
            "/api/v1/auth/users",
            headers=headers,
            json={
                "email": emp_email,
                "password": emp_pass,
                "full_name": "Initial Employee",
                "role": "STAFF",
            },
        )
        assert create_res.status_code == 201, create_res.text
        emp_id = create_res.json()["id"]

        # 2. List organization users (admin succeeds, staff gets 403)
        list_res = client.get("/api/v1/auth/users", headers=headers)
        assert list_res.status_code == 200
        assert any(u["id"] == emp_id for u in list_res.json())

        staff_login = client.post("/api/v1/auth/login", json={"email": emp_email, "password": emp_pass})
        assert staff_login.status_code == 200
        staff_headers = {"Authorization": f"Bearer {staff_login.json()['access_token']}"}
        assert client.get("/api/v1/auth/users", headers=staff_headers).status_code == 403

        # 3. Admin updates employee role STAFF -> MANAGER (and cannot assign SUPER_ADMIN or change own role)
        role_res = client.patch(
            f"/api/v1/auth/users/{emp_id}/role",
            headers=headers,
            json={"role": "MANAGER"},
        )
        assert role_res.status_code == 200
        assert role_res.json()["role"] == "MANAGER"

        assert (
            client.patch(
                f"/api/v1/auth/users/{emp_id}/role",
                headers=headers,
                json={"role": "SUPER_ADMIN"},
            ).status_code
            == 400
        )
        assert (
            client.patch(
                f"/api/v1/auth/users/{ctx['admin_user_id']}/role",
                headers=headers,
                json={"role": "STAFF"},
            ).status_code
            == 400
        )

        # 4. Admin edits name & phone number and inspects/revokes active sessions
        edit_res = client.patch(
            f"/api/v1/auth/users/{emp_id}",
            headers=headers,
            json={"full_name": "Updated Manager Name", "phone_number": "+251911223344"},
        )
        assert edit_res.status_code == 200
        assert edit_res.json()["full_name"] == "Updated Manager Name"
        assert edit_res.json()["phone_number"] == "+251911223344"

        sessions_res = client.get(f"/api/v1/auth/users/{emp_id}/sessions", headers=headers)
        assert sessions_res.status_code == 200
        sessions = sessions_res.json()
        assert len(sessions) >= 1

        rev_res = client.post(
            f"/api/v1/auth/users/{emp_id}/sessions/{sessions[0]['id']}/revoke",
            headers=headers,
        )
        assert rev_res.status_code == 200
        assert len(client.get(f"/api/v1/auth/users/{emp_id}/sessions", headers=headers).json()) == len(sessions) - 1

        # 5. Admin cannot self-deactivate, but deactivating employee blocks future logins & clears sessions
        assert (
            client.patch(
                f"/api/v1/auth/users/{ctx['admin_user_id']}",
                headers=headers,
                json={"is_active": False},
            ).status_code
            == 400
        )
        deact_res = client.patch(
            f"/api/v1/auth/users/{emp_id}",
            headers=headers,
            json={"is_active": False},
        )
        assert deact_res.status_code == 200
        assert deact_res.json()["is_active"] is False

        blocked_login = client.post("/api/v1/auth/login", json={"email": emp_email, "password": emp_pass})
        assert blocked_login.status_code == 401
        assert client.get(f"/api/v1/auth/users/{emp_id}/sessions", headers=headers).json() == []
    finally:
        _cleanup_org(ctx["org_id"])


def test_department_patch_updates_metadata_quota_and_company_drive_root():
    ctx = _provision_admin("phase6-depts")
    headers = ctx["headers"]
    try:
        dept_res = client.post(
            "/api/v1/departments",
            headers=headers,
            json={"name": "Procurement Unit", "code": "PROC", "description": "Initial scope", "storage_quota_gb": 2.0},
        )
        assert dept_res.status_code == 201, dept_res.text
        dept_id = dept_res.json()["id"]

        other_res = client.post(
            "/api/v1/departments",
            headers=headers,
            json={"name": "Audit Office", "code": "AUD"},
        )
        assert other_res.status_code == 201

        # Duplicate code conflict -> 409
        conflict = client.patch(
            f"/api/v1/departments/{dept_id}",
            headers=headers,
            json={"code": "AUD"},
        )
        assert conflict.status_code == 409

        # Update name, code, description, and storage quota
        patch_res = client.patch(
            f"/api/v1/departments/{dept_id}",
            headers=headers,
            json={
                "name": "Strategic Procurement",
                "code": "SPROC",
                "description": "Updated corporate purchasing",
                "storage_quota_gb": 4.0,
            },
        )
        assert patch_res.status_code == 200, patch_res.text
        updated = patch_res.json()
        assert updated["name"] == "Strategic Procurement"
        assert updated["code"] == "SPROC"
        assert updated["description"] == "Updated corporate purchasing"
        assert updated["storage_quota_gb"] == 4.0

        # Verify Company Drive root folder name stayed synced
        db = SessionLocal()
        try:
            folder = (
                db.query(FileItem)
                .filter(
                    FileItem.organization_id == uuid.UUID(ctx["org_id"]),
                    FileItem.department_id == uuid.UUID(dept_id),
                    FileItem.drive_type == DriveType.COMPANY,
                    FileItem.is_folder.is_(True),
                )
                .first()
            )
            assert folder is not None
            assert folder.name == "Strategic Procurement (SPROC)"
        finally:
            db.close()
    finally:
        _cleanup_org(ctx["org_id"])
