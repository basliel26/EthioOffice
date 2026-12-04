import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class DirectoryConfigUpsert(BaseModel):
    enabled: bool = True
    server_url: str = Field(..., min_length=4, max_length=512, description="e.g. ldaps://ad.company.et:636")
    use_ssl: bool = True
    base_dn: str = Field(..., min_length=3, max_length=512, description="e.g. DC=company,DC=et")
    bind_dn: str = Field(..., min_length=3, max_length=512)
    bind_password: Optional[str] = Field(None, description="Leave blank to keep existing stored password")
    user_search_filter: str = Field("(&(objectClass=person)(mail=*))", min_length=3, max_length=512)
    email_attribute: str = Field("mail", min_length=1, max_length=100)
    name_attribute: str = Field("displayName", min_length=1, max_length=100)
    department_attribute: str = Field("department", min_length=1, max_length=100)
    default_role: str = Field("STAFF", description="STAFF or MANAGER")


class DirectoryConfigResponse(BaseModel):
    id: Optional[uuid.UUID] = None
    organization_id: uuid.UUID
    configured: bool = False
    enabled: bool = False
    server_url: str = ""
    use_ssl: bool = True
    base_dn: str = ""
    bind_dn: str = ""
    has_bind_password: bool = False
    user_search_filter: str = "(&(objectClass=person)(mail=*))"
    email_attribute: str = "mail"
    name_attribute: str = "displayName"
    department_attribute: str = "department"
    default_role: str = "STAFF"
    last_sync_at: Optional[datetime] = None
    last_sync_status: Optional[str] = None
    last_sync_summary: Optional[str] = None
    licensed: bool = False

    model_config = ConfigDict(from_attributes=True)


class DirectorySampleUser(BaseModel):
    dn: str
    email: str
    full_name: str
    department: Optional[str] = None


class DirectoryTestResponse(BaseModel):
    success: bool
    matched_entries: int
    message: str
    sample_users: List[DirectorySampleUser] = []


class DirectorySyncRequest(BaseModel):
    dry_run: bool = False


class DirectorySyncResponse(BaseModel):
    dry_run: bool
    status: str
    matched_entries: int
    created_count: int
    updated_count: int
    skipped_count: int
    department_assignments: int
    errors: List[str] = []
    synced_at: datetime
