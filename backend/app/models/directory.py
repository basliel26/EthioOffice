import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base


class DirectoryConfig(Base):
    """Per-organization LDAP / Active Directory synchronization configuration."""

    __tablename__ = "directory_configs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id = Column(
        UUID(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )

    enabled = Column(Boolean, default=False, nullable=False)
    server_url = Column(String(512), nullable=False)  # e.g., ldaps://ad.company.et:636
    use_ssl = Column(Boolean, default=True, nullable=False)
    base_dn = Column(String(512), nullable=False)  # e.g., DC=company,DC=et
    bind_dn = Column(String(512), nullable=False)
    bind_password_encrypted = Column(String(1024), nullable=True)

    user_search_filter = Column(String(512), default="(&(objectClass=person)(mail=*))", nullable=False)
    email_attribute = Column(String(100), default="mail", nullable=False)
    name_attribute = Column(String(100), default="displayName", nullable=False)
    department_attribute = Column(String(100), default="department", nullable=False)
    default_role = Column(String(30), default="STAFF", nullable=False)

    last_sync_at = Column(DateTime(timezone=True), nullable=True)
    last_sync_status = Column(String(30), nullable=True)
    last_sync_summary = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    organization = relationship("Organization", back_populates="directory_config")
