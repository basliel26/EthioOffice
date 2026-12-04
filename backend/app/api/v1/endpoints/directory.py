from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.models.user import User
from app.schemas.directory import (
    DirectoryConfigResponse,
    DirectoryConfigUpsert,
    DirectorySyncRequest,
    DirectorySyncResponse,
    DirectoryTestResponse,
)
from app.services.capability_service import FeatureNotLicensedError, LicenseReadOnlyLockdownError
from app.services.directory_sync_service import (
    DirectoryConfigError,
    DirectoryConnectionError,
    DirectorySyncService,
)

router = APIRouter()


@router.get("/config", response_model=DirectoryConfigResponse)
def get_directory_config(
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    return DirectorySyncService.get_config(db, current_admin.organization_id)


@router.put("/config", response_model=DirectoryConfigResponse)
def save_directory_config(
    payload: DirectoryConfigUpsert,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    try:
        return DirectorySyncService.upsert_config(
            db=db,
            org_id=current_admin.organization_id,
            payload=payload,
            actor=current_admin,
        )
    except LicenseReadOnlyLockdownError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "LICENSE_LOCKDOWN_READ_ONLY", "message": str(e)},
        )
    except FeatureNotLicensedError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except DirectoryConfigError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/test-connection", response_model=DirectoryTestResponse)
def test_directory_connection(
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    try:
        return DirectorySyncService.test_connection(db, current_admin.organization_id)
    except FeatureNotLicensedError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except DirectoryConfigError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except DirectoryConnectionError as e:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e))


@router.post("/sync", response_model=DirectorySyncResponse)
def sync_directory_users(
    payload: DirectorySyncRequest = DirectorySyncRequest(),
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    try:
        return DirectorySyncService.sync_directory(
            db=db,
            org_id=current_admin.organization_id,
            actor=current_admin,
            dry_run=payload.dry_run,
        )
    except LicenseReadOnlyLockdownError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "LICENSE_LOCKDOWN_READ_ONLY", "message": str(e)},
        )
    except FeatureNotLicensedError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except DirectoryConfigError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except DirectoryConnectionError as e:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e))
