import uuid
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, ConfigDict, Field
from app.schemas.auth import UserResponse


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)
    mfa_code: Optional[str] = None


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8, description="Minimum 8 characters with letters and numbers")


class SessionResponse(BaseModel):
    id: uuid.UUID
    client_ip: Optional[str]
    user_agent: Optional[str]
    last_active_at: datetime
    created_at: datetime
    is_current: bool = False

    model_config = ConfigDict(from_attributes=True)


class CreateUserRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, description="Minimum 8 characters with letters and numbers")
    full_name: str = Field(..., min_length=2, max_length=150)
    role: Optional[str] = "STAFF"


class UpdateUserRoleRequest(BaseModel):
    role: str = Field(..., description="ADMIN, MANAGER, or STAFF")


class AdminUserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    phone_number: Optional[str] = Field(None, max_length=50)
    is_active: Optional[bool] = None


class MfaChallengeVerifyRequest(BaseModel):
    mfa_token: str = Field(..., min_length=10)
    code: str = Field(..., min_length=6, max_length=20)


class MfaStatusResponse(BaseModel):
    mfa_enabled: bool
    mfa_enrolled_at: Optional[datetime] = None
    backup_codes_remaining: int = 0
    org_requires_admin_mfa: bool = False


class MfaSetupResponse(BaseModel):
    secret: str
    otpauth_uri: str
    qr_svg_data_uri: str


class MfaConfirmRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=12)


class MfaConfirmResponse(BaseModel):
    mfa_enabled: bool
    recovery_codes: List[str]


class MfaActionWithPasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    code: str = Field(..., min_length=6, max_length=20)


class DualTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse
