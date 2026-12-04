"""
EthioOffice Storage & Hierarchy Domain Service
Implements the Storage Repository Pattern, streamed chunk I/O, SHA-256 CAS deduplication,
hierarchical breadcrumb path resolution, cycle-safe directory moves, and cascading trash lifecycles.
"""

import os
import io
import abc
import uuid
import hashlib
from datetime import datetime, timezone
from typing import Optional, List, Tuple, BinaryIO, Set, Iterator
from collections import deque
from fastapi.responses import FileResponse, StreamingResponse, Response
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, func

from app.core.config import settings
from app.core.file_security import (
    encrypt_chunked_file,
    inspect_file_content,
    is_encrypted_payload,
    iter_decrypted_file_chunks,
    read_file_bytes_transparent,
    scan_chunks_with_clamav,
)
from app.models.organization import Organization
from app.models.file import FileItem, FileVersion, DriveType
from app.models.lock import FileLock
from app.models.user import User, UserRole
from app.models.department import Department
from app.models.audit import AuditLog, AuditAction
from app.models.favorite import UserFavorite
from app.models.tag import FileTag
from app.services.tenant_service import TenantService, StorageQuotaExceededError
from app.services.capability_service import CapabilityService, LicenseReadOnlyLockdownError
from app.core.ethiopian_calendar import format_ethiopian_date
from app.schemas.file import (
    FileItemResponse,
    BreadcrumbItem,
    FileLockInfo,
    BatchMoveResponse,
    BatchDeleteResponse,
    StorageAnalyticsResponse,
    LargestFileSummary,
    RecentFileItemResponse,
    EmptyTrashResponse,
)


# =====================================================================
# Domain Exceptions
# =====================================================================

class StorageDomainError(Exception):
    """Base exception for file storage operations."""
    pass


class FileItemNotFoundError(StorageDomainError):
    pass


class FolderCycleError(StorageDomainError):
    """Raised when moving a folder into itself or its own subfolder."""
    pass


class FileItemConflictError(StorageDomainError):
    """Raised when an item with the same name already exists in the folder."""
    pass


class DriveAccessDeniedError(StorageDomainError):
    pass


class FilePayloadMissingError(StorageDomainError):
    pass


class SecurityViolationError(StorageDomainError):
    """Raised when an uploaded file violates enterprise malware or path traversal policies."""
    pass


class FileLockedError(StorageDomainError):
    """Raised when an operation is blocked because the file is locked by another user (HTTP 423)."""
    def __init__(self, message: str, locked_by_name: str = "", expires_at: Optional[datetime] = None):
        super().__init__(message)
        self.locked_by_name = locked_by_name
        self.expires_at = expires_at


# =====================================================================
# Enterprise File Security & Sanitization
# Allows software setups, application installers (.exe, .msi, .dmg, .pkg, .deb, .rpm, .apk, .iso, .zip),
# while blocking raw dangerous script/macro execution payloads.
DANGEROUS_EXTENSIONS = {
    ".bat", ".cmd", ".sh", ".bash", ".vbs", ".ps1", ".scr",
    ".com", ".pif", ".hta", ".cpl", ".wsf", ".vbe", ".reg",
    ".php", ".jsp", ".asp", ".aspx"
}


def validate_file_security(filename: str) -> str:
    """
    Validates uploaded file against dangerous malware extensions and path traversal attacks.
    Returns cleaned filename.
    """
    if not filename or not filename.strip():
        raise SecurityViolationError("የፋይል ስም ባዶ መሆን አይችልም (Filename cannot be empty)")

    clean_name = os.path.basename(filename.strip())
    if not clean_name:
        raise SecurityViolationError("የተሳሳተ የፋይል ስም (Invalid filename)")

    # Check path traversal
    if ".." in filename or "/" in filename or "\\" in filename or "\0" in filename:
        raise SecurityViolationError("የተከለከለ የፋይል መንገድ ቁምፊ (Prohibited path traversal sequence in filename)")

    ext = os.path.splitext(clean_name)[1].lower()
    if ext in DANGEROUS_EXTENSIONS:
        raise SecurityViolationError(
            f"ይህ የፋይል አይነት ({ext}) ለደህንነት ሲባል የተከለከለ ነው (Executable and script file extensions '{ext}' are strictly prohibited for enterprise security)"
        )
    return clean_name


# =====================================================================
# Storage Provider Abstraction
# =====================================================================

class StorageProvider(abc.ABC):
    @abc.abstractmethod
    def save_stream(self, stream: BinaryIO, org_id: uuid.UUID, filename: str) -> Tuple[str, str, int]:
        """
        Consumes stream, writes to storage, returns (rel_storage_path, sha256_checksum, size_bytes).
        """
        pass

    @abc.abstractmethod
    def open_stream(self, rel_storage_path: str) -> BinaryIO:
        pass

    @abc.abstractmethod
    def exists(self, rel_storage_path: str) -> bool:
        pass

    @abc.abstractmethod
    def delete_payload(self, rel_storage_path: str) -> bool:
        pass

    @abc.abstractmethod
    def get_full_path(self, rel_storage_path: str) -> str:
        pass


class LocalStorageProvider(StorageProvider):
    def __init__(self, root_dir: str):
        self.root_dir = os.path.abspath(root_dir)
        os.makedirs(self.root_dir, exist_ok=True)

    def save_stream(self, stream: BinaryIO, org_id: uuid.UUID, filename: str) -> Tuple[str, str, int]:
        org_dir = os.path.join(self.root_dir, str(org_id))
        os.makedirs(org_dir, exist_ok=True)

        temp_filename = f"temp_{uuid.uuid4().hex}.tmp"
        temp_path = os.path.join(org_dir, temp_filename)

        sha256 = hashlib.sha256()
        bytes_written = 0
        inspected_head = False

        def _plain_chunk_generator() -> Iterator[bytes]:
            nonlocal bytes_written, inspected_head
            while True:
                chunk = stream.read(64 * 1024)
                if not chunk:
                    break
                if not inspected_head:
                    inspected_head = True
                    violation = inspect_file_content(filename, chunk[:4096])
                    if violation:
                        raise SecurityViolationError(violation)
                sha256.update(chunk)
                bytes_written += len(chunk)
                yield chunk

        try:
            enc_key = (settings.STORAGE_ENCRYPTION_KEY or "").strip() or None
            if enc_key:
                encrypt_chunked_file(_plain_chunk_generator(), temp_path, enc_key)
            else:
                with open(temp_path, "wb") as f_out:
                    for chunk in _plain_chunk_generator():
                        f_out.write(chunk)

            if settings.CLAMAV_ENABLED:
                is_clean, detail = scan_chunks_with_clamav(
                    iter_decrypted_file_chunks(temp_path, enc_key)
                )
                if not is_clean:
                    raise SecurityViolationError(f"Malware scan blocked upload ({detail})")
        except Exception:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            raise

        checksum = sha256.hexdigest()
        ext = os.path.splitext(filename)[1].lower()
        final_filename = f"{uuid.uuid4().hex}{ext}"
        final_path = os.path.join(org_dir, final_filename)

        os.replace(temp_path, final_path)
        rel_path = os.path.relpath(final_path, self.root_dir)
        return rel_path, checksum, bytes_written

    def open_stream(self, rel_storage_path: str) -> BinaryIO:
        full_path = self.get_full_path(rel_storage_path)
        if not os.path.exists(full_path):
            raise FilePayloadMissingError("Physical file missing on server disk")
        if is_encrypted_payload(full_path):
            return io.BytesIO(read_file_bytes_transparent(full_path))
        return open(full_path, "rb")

    def iter_decrypted_chunks(self, full_or_rel_path: str) -> Iterator[bytes]:
        full_path = (
            full_or_rel_path
            if os.path.isabs(full_or_rel_path)
            else self.get_full_path(full_or_rel_path)
        )
        if not os.path.exists(full_path):
            raise FilePayloadMissingError("Physical file missing on server disk")
        return iter_decrypted_file_chunks(full_path, settings.STORAGE_ENCRYPTION_KEY)

    def read_bytes(self, full_or_rel_path: str) -> bytes:
        full_path = (
            full_or_rel_path
            if os.path.isabs(full_or_rel_path)
            else self.get_full_path(full_or_rel_path)
        )
        if not os.path.exists(full_path):
            raise FilePayloadMissingError("Physical file missing on server disk")
        return read_file_bytes_transparent(full_path, settings.STORAGE_ENCRYPTION_KEY)

    def exists(self, rel_storage_path: str) -> bool:
        return os.path.exists(self.get_full_path(rel_storage_path))

    def delete_payload(self, rel_storage_path: str) -> bool:
        full_path = self.get_full_path(rel_storage_path)
        if os.path.exists(full_path):
            os.remove(full_path)
            return True
        return False

    def get_full_path(self, rel_storage_path: str) -> str:
        return os.path.join(self.root_dir, rel_storage_path)


# Default provider instance
storage_provider = LocalStorageProvider(settings.STORAGE_ROOT)


def build_storage_file_response(
    file_path: str,
    media_type: str,
    headers: dict,
) -> Response:
    """
    Returns zero-copy FileResponse for unencrypted payloads on disk, or a transparent
    AES-256-GCM decrypted StreamingResponse when at-rest encryption was used.
    """
    if is_encrypted_payload(file_path):
        stream_headers = dict(headers)
        stream_headers.pop("Accept-Ranges", None)
        return StreamingResponse(
            storage_provider.iter_decrypted_chunks(file_path),
            media_type=media_type,
            headers=stream_headers,
        )
    return FileResponse(
        path=file_path,
        media_type=media_type,
        headers=headers,
    )


# =====================================================================
# Domain Service
# =====================================================================

class StorageService:
    @classmethod
    def to_file_response(
        cls,
        db: Session,
        item: FileItem,
        current_user: Optional[User] = None,
        precomputed_counts: Optional[Tuple[int, int]] = None,
        is_starred_precomputed: Optional[bool] = None,
    ) -> FileItemResponse:
        """Converts ORM entity to API response model with calculated counts, lock status, star status, and tags."""
        is_locked = False
        lock_info = None
        if item.lock and item.lock.expires_at > datetime.now(timezone.utc):
            is_locked = True
            lock_info = FileLockInfo(
                locked_by_name=item.lock.locked_by.full_name if item.lock.locked_by else "Colleague",
                locked_by_id=item.lock.locked_by_id,
                reason=item.lock.reason,
                expires_at=item.lock.expires_at,
            )

        if precomputed_counts is not None:
            subfolder_count, file_count = precomputed_counts
        else:
            subfolder_count = 0
            file_count = 0
            if item.is_folder:
                subfolder_count = db.query(FileItem).filter(
                    FileItem.parent_id == item.id,
                    FileItem.is_folder == True,
                    FileItem.is_deleted == False
                ).count()
                file_count = db.query(FileItem).filter(
                    FileItem.parent_id == item.id,
                    FileItem.is_folder == False,
                    FileItem.is_deleted == False
                ).count()

        ec_date = format_ethiopian_date(item.created_at.date()) if item.created_at else None

        # Check starred status
        if is_starred_precomputed is not None:
            is_starred = is_starred_precomputed
        else:
            is_starred = False
            if current_user:
                fav = db.query(UserFavorite).filter(
                    UserFavorite.user_id == current_user.id,
                    UserFavorite.file_id == item.id,
                ).first()
                is_starred = fav is not None

        # Collect tags
        tags_list = []
        if hasattr(item, "tags") and item.tags:
            tags_list = [ft.tag.name for ft in item.tags if ft.tag]

        return FileItemResponse(
            id=item.id,
            name=item.name,
            is_folder=item.is_folder,
            parent_id=item.parent_id,
            drive_type=item.drive_type.value if hasattr(item.drive_type, "value") else str(item.drive_type),
            mime_type=item.mime_type,
            size_bytes=item.size_bytes,
            owner_id=item.owner_id,
            owner_name=item.owner.full_name if item.owner else None,
            department_id=item.department_id,
            is_deleted=item.is_deleted,
            is_locked=is_locked,
            lock_info=lock_info,
            subfolder_count=subfolder_count,
            file_count=file_count,
            is_starred=is_starred,
            tags=tags_list,
            created_at=item.created_at,
            updated_at=item.updated_at,
            ec_created_at=ec_date,
        )

    @classmethod
    def get_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        user: User,
        include_deleted: bool = False,
    ) -> FileItem:
        """Retrieves an item with organization scoping and drive-level ownership checks."""
        query = db.query(FileItem).filter(
            FileItem.id == item_id,
            FileItem.organization_id == org_id,
        )
        if not include_deleted:
            query = query.filter(FileItem.is_deleted == False)

        item = query.first()
        if not item:
            raise FileItemNotFoundError("ፋይሉ ወይም ፎልደሩ አልተገኘም (File or folder not found)")

        # Access Verification (Ownership, Department, or Shared Access)
        if item.drive_type == DriveType.PERSONAL:
            if item.owner_id != user.id and not user.is_superuser and not user.is_admin:
                from app.services.share_service import ShareService
                perm = ShareService.resolve_effective_permission(db, item, user)
                if not perm:
                    raise DriveAccessDeniedError("የግል ድራይቭ ፋይልን የማየት ፈቃድ የለዎትም (Access denied: Personal drive item belongs to another user)")
        elif item.drive_type == DriveType.COMPANY:
            user_dept_ids = {ud.department_id for ud in user.departments}
            if item.department_id and item.department_id not in user_dept_ids and not (user.is_admin or user.is_superuser):
                from app.services.share_service import ShareService
                perm = ShareService.resolve_effective_permission(db, item, user)
                if not perm:
                    raise DriveAccessDeniedError("የዚህ ክፍል ፋይልን የማየት ፈቃድ የለዎትም (Access denied: File belongs to another department)")

        return item

    @classmethod
    def list_items(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user: User,
        drive_type: str = "PERSONAL",
        parent_id: Optional[uuid.UUID] = None,
        department_id: Optional[uuid.UUID] = None,
        search: Optional[str] = None,
    ) -> List[FileItemResponse]:
        """Lists directory items scoped by drive partition and user role."""
        query = db.query(FileItem).filter(FileItem.organization_id == org_id)

        if drive_type.upper() == "TRASH":
            query = query.filter(FileItem.is_deleted == True)
            if user.role == UserRole.STAFF and not user.is_superuser:
                query = query.filter(FileItem.deleted_by_id == user.id)
        else:
            query = query.filter(FileItem.is_deleted == False)
            if drive_type.upper() == "PERSONAL":
                query = query.filter(
                    FileItem.drive_type == DriveType.PERSONAL,
                    FileItem.owner_id == user.id
                )
            elif drive_type.upper() == "COMPANY":
                query = query.filter(FileItem.drive_type == DriveType.COMPANY)
                if department_id:
                    query = query.filter(FileItem.department_id == department_id)

            if search and search.strip():
                query = query.filter(FileItem.name.ilike(f"%{search.strip()}%"))
            else:
                if parent_id:
                    query = query.filter(FileItem.parent_id == parent_id)
                else:
                    query = query.filter(FileItem.parent_id == None)

        query = query.options(
            joinedload(FileItem.lock).joinedload(FileLock.locked_by),
            joinedload(FileItem.tags).joinedload(FileTag.tag),
            joinedload(FileItem.owner)
        )
        items = query.order_by(FileItem.is_folder.desc(), FileItem.name.asc()).all()

        # Precompute folder child counts in a single bulk query
        folder_ids = [i.id for i in items if i.is_folder]
        folder_counts = {}
        if folder_ids:
            counts = db.query(
                FileItem.parent_id,
                FileItem.is_folder,
                func.count(FileItem.id)
            ).filter(
                FileItem.parent_id.in_(folder_ids),
                FileItem.is_deleted == False
            ).group_by(FileItem.parent_id, FileItem.is_folder).all()
            for pid, is_f, cnt in counts:
                if pid not in folder_counts:
                    folder_counts[pid] = [0, 0]
                if is_f:
                    folder_counts[pid][0] = cnt
                else:
                    folder_counts[pid][1] = cnt

        # Precompute starred status in a single bulk query
        item_ids = [i.id for i in items]
        starred_ids = set()
        if item_ids and user:
            favs = db.query(UserFavorite.file_id).filter(
                UserFavorite.user_id == user.id,
                UserFavorite.file_id.in_(item_ids)
            ).all()
            starred_ids = {f[0] for f in favs}

        return [
            cls.to_file_response(
                db,
                i,
                current_user=user,
                precomputed_counts=tuple(folder_counts.get(i.id, [0, 0])) if i.is_folder else (0, 0),
                is_starred_precomputed=(i.id in starred_ids),
            )
            for i in items
        ]

    @classmethod
    def create_folder(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user: User,
        name: str,
        parent_id: Optional[uuid.UUID] = None,
        drive_type: str = "PERSONAL",
        department_id: Optional[uuid.UUID] = None,
    ) -> FileItemResponse:
        """Creates a directory with write lockdown enforcement, parent validation, and duplicate checks."""
        # Module 3 Enterprise Write Lockdown check
        CapabilityService.verify_organization_write_access(db, org_id)

        clean_name = name.strip()
        if not clean_name or ".." in name or "/" in name or "\\" in name or "\0" in name:
            raise SecurityViolationError("የተከለከለ የአቃፊ ስም (Prohibited path characters in folder name)")
        drive_enum = DriveType.COMPANY if drive_type.upper() == "COMPANY" else DriveType.PERSONAL

        # Validate parent folder if specified
        if parent_id:
            parent = cls.get_item(db, org_id, parent_id, user)
            if not parent.is_folder:
                raise StorageDomainError("የተመረጠው ወላጅ አቃፊ (Parent) ፎልደር አይደለም (Target parent is not a folder)")
            drive_enum = parent.drive_type
            department_id = parent.department_id

        # Check duplicate name within the parent
        existing = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.parent_id == parent_id,
            FileItem.name == clean_name,
            FileItem.is_deleted == False,
        )
        if drive_enum == DriveType.PERSONAL:
            existing = existing.filter(FileItem.owner_id == user.id)
        if existing.first():
            raise FileItemConflictError(f"በዚህ አቃፊ ውስጥ '{clean_name}' የተባለ ፋይል ወይም ፎልደር አለ (An item named '{clean_name}' already exists in this folder)")

        folder = FileItem(
            organization_id=org_id,
            name=clean_name,
            is_folder=True,
            parent_id=parent_id,
            drive_type=drive_enum,
            owner_id=user.id,
            department_id=department_id,
        )
        db.add(folder)
        db.flush()

        audit = AuditLog(
            organization_id=org_id,
            user_id=user.id,
            action=AuditAction.UPLOAD,
            target_type="FOLDER",
            target_id=folder.id,
            target_name=folder.name,
            details={"drive_type": drive_enum.value, "parent_id": str(parent_id) if parent_id else None}
        )
        db.add(audit)
        db.commit()
        db.refresh(folder)

        return cls.to_file_response(db, folder)

    @classmethod
    def upload_file_stream(
        cls,
        db: Session,
        org_id: uuid.UUID,
        user: User,
        stream: BinaryIO,
        filename: str,
        content_type: Optional[str] = None,
        parent_id: Optional[uuid.UUID] = None,
        drive_type: str = "PERSONAL",
        department_id: Optional[uuid.UUID] = None,
    ) -> FileItemResponse:
        """
        Uploads document using 64KB memory-capped chunked streaming, computes SHA-256 on the fly,
        enforces CAS deduplication, and records quota usage atomically.
        """
        # Module 3 Enterprise Write Lockdown check
        CapabilityService.verify_organization_write_access(db, org_id)

        # Enterprise INSA Malware & Traversal Security check
        clean_filename = validate_file_security(filename)
        drive_enum = DriveType.COMPANY if drive_type.upper() == "COMPANY" else DriveType.PERSONAL

        if parent_id:
            parent = cls.get_item(db, org_id, parent_id, user)
            if not parent.is_folder:
                raise StorageDomainError("የተመረጠው ወላጅ አቃፊ (Parent) ፎልደር አይደለም")
            drive_enum = parent.drive_type
            department_id = parent.department_id

        # 1. Stream payload to storage and calculate SHA-256
        rel_storage_path, sha256_checksum, size_bytes = storage_provider.save_stream(stream, org_id, clean_filename)

        # 2. Check maximum upload size
        max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
        if size_bytes > max_bytes:
            storage_provider.delete_payload(rel_storage_path)
            raise StorageDomainError(f"የፋይሉ መጠን ከተፈቀደው {settings.MAX_UPLOAD_SIZE_MB}MB በላይ ነው (File exceeds max limit)")

        # 3. Check storage quota budget
        try:
            TenantService.check_storage_budget(db, org_id, size_bytes, dept_id=department_id)
        except StorageQuotaExceededError as e:
            storage_provider.delete_payload(rel_storage_path)
            raise e

        # 4. Content-Addressable Storage (CAS) Deduplication
        # Check if identical payload already exists for this organization
        existing_version = db.query(FileVersion).join(FileItem).filter(
            FileItem.organization_id == org_id,
            FileVersion.checksum_sha256 == sha256_checksum,
            FileVersion.size_bytes == size_bytes,
        ).first()

        is_deduplicated = False
        if existing_version and storage_provider.exists(existing_version.storage_path):
            # Payload already exists: remove duplicate disk file and reuse existing storage path!
            storage_provider.delete_payload(rel_storage_path)
            rel_storage_path = existing_version.storage_path
            is_deduplicated = True

        # 5. Create or version FileItem
        file_item = FileItem(
            organization_id=org_id,
            name=clean_filename,
            is_folder=False,
            parent_id=parent_id,
            drive_type=drive_enum,
            owner_id=user.id,
            department_id=department_id,
            mime_type=content_type or "application/octet-stream",
            size_bytes=size_bytes,
        )
        db.add(file_item)
        db.flush()

        version = FileVersion(
            file_id=file_item.id,
            version_number=1,
            storage_path=rel_storage_path,
            checksum_sha256=sha256_checksum,
            size_bytes=size_bytes,
            created_by_id=user.id,
            change_summary="Initial upload (CAS Deduplicated)" if is_deduplicated else "Initial upload",
        )
        db.add(version)
        db.flush()

        file_item.current_version_id = version.id

        # 6. Record storage quota change
        TenantService.record_storage_change(db, org_id, size_bytes, dept_id=department_id)

        # 7. Audit log
        audit = AuditLog(
            organization_id=org_id,
            user_id=user.id,
            action=AuditAction.UPLOAD,
            target_type="FILE",
            target_id=file_item.id,
            target_name=file_item.name,
            details={
                "size_bytes": size_bytes,
                "sha256": sha256_checksum,
                "deduplicated": is_deduplicated,
                "drive_type": drive_enum.value
            }
        )
        db.add(audit)
        db.commit()
        db.refresh(file_item)

        # Trigger Module 10 Search Engine Indexing
        try:
            from app.services.search_service import SearchService
            SearchService.index_file(db, file_item.id)
        except Exception:
            pass

        return cls.to_file_response(db, file_item)

    @classmethod
    def get_breadcrumbs(cls, db: Session, org_id: uuid.UUID, item_id: uuid.UUID) -> List[BreadcrumbItem]:
        """Walks up ancestor pointers to compute the hierarchical breadcrumbs path."""
        breadcrumbs: List[BreadcrumbItem] = []
        current_id: Optional[uuid.UUID] = item_id

        visited: Set[uuid.UUID] = set()
        while current_id:
            if current_id in visited:
                break  # Protect against legacy corrupt cycles
            visited.add(current_id)

            item = db.query(FileItem).filter(FileItem.id == current_id, FileItem.organization_id == org_id).first()
            if not item:
                break

            breadcrumbs.append(BreadcrumbItem(id=item.id, name=item.name, is_folder=item.is_folder))
            current_id = item.parent_id

        breadcrumbs.reverse()
        return breadcrumbs

    @classmethod
    def _verify_lock_unlocked(cls, db: Session, item: FileItem, actor: User) -> None:
        """Ensures file is not locked by another user before mutations."""
        if item.is_folder:
            return
        lock = db.query(FileLock).filter(FileLock.file_id == item.id).first()
        if not lock:
            return
        now = datetime.now(timezone.utc)
        if lock.expires_at <= now:
            db.delete(lock)
            db.commit()
            return
        if lock.locked_by_id != actor.id and not actor.is_superuser:
            holder_name = lock.locked_by.full_name if lock.locked_by else "Colleague"
            raise FileLockedError(
                f"ይህ ፋይል በ{holder_name} ተቆልፏል (File is locked by {holder_name})",
                locked_by_name=holder_name,
                expires_at=lock.expires_at,
            )

    @classmethod
    def move_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        new_parent_id: Optional[uuid.UUID],
        actor: User
    ) -> FileItemResponse:
        """
        Moves an item to another parent folder with strict Anti-Loop / Cycle detection.
        Prevents moving a folder into itself or any of its descendant children.
        """
        CapabilityService.verify_organization_write_access(db, org_id)

        item = cls.get_item(db, org_id, item_id, actor)
        cls._verify_lock_unlocked(db, item, actor)

        from app.services.share_service import ShareService
        from app.models.share import SharePermission
        effective = ShareService.resolve_effective_permission(db, item, actor)
        if effective != SharePermission.EDITOR:
            raise DriveAccessDeniedError("ፋይሉን ወይም ፎልደሩን የማዛወር ፈቃድ የለዎትም (Read-only access: Editor permission required to move)")

        if new_parent_id:
            if new_parent_id == item.id:
                raise FolderCycleError("አቃፊን ወደ ራሱ ማንቀሳቀስ አይቻልም (Cannot move a folder into itself)")

            new_parent = cls.get_item(db, org_id, new_parent_id, actor)
            dest_perm = ShareService.resolve_effective_permission(db, new_parent, actor)
            if dest_perm != SharePermission.EDITOR:
                raise DriveAccessDeniedError("ወደ ተመረጠው ፎልደር ፋይል የማዛወር ፈቃድ የለዎትም (Editor permission required in destination folder)")
            if not new_parent.is_folder:
                raise StorageDomainError("የተመረጠው ወላጅ አቃፊ (Parent) ፎልደር አይደለም")

            # Cycle Detection: Walk up ancestors of target folder to ensure item is not in the ancestor path
            curr = new_parent
            while curr:
                if curr.id == item.id:
                    raise FolderCycleError("አቃፊን ወደ ራሱ ንዑስ ቅርንጫፍ ማንቀሳቀስ አይቻልም (Cycle detected: Cannot move a folder into its own descendant subfolder)")
                curr = curr.parent if curr.parent_id else None

            # Enforce drive type consistency
            item.drive_type = new_parent.drive_type
            item.department_id = new_parent.department_id

        item.parent_id = new_parent_id

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.UPLOAD,
            target_type="FOLDER" if item.is_folder else "FILE",
            target_id=item.id,
            target_name=item.name,
            details={"action": "MOVE", "new_parent_id": str(new_parent_id) if new_parent_id else None}
        )
        db.add(audit)
        db.commit()
        db.refresh(item)

        resp = cls.to_file_response(db, item)
        resp.breadcrumbs = cls.get_breadcrumbs(db, org_id, item.id)
        return resp

    @classmethod
    def rename_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        new_name: str,
        actor: User
    ) -> FileItemResponse:
        """Renames an item with duplicate checking within the parent."""
        CapabilityService.verify_organization_write_access(db, org_id)

        item = cls.get_item(db, org_id, item_id, actor)
        cls._verify_lock_unlocked(db, item, actor)

        from app.services.share_service import ShareService
        from app.models.share import SharePermission
        effective = ShareService.resolve_effective_permission(db, item, actor)
        if effective != SharePermission.EDITOR:
            raise DriveAccessDeniedError("ፋይሉን ወይም ፎልደሩን የመቀየር ፈቃድ የለዎትም (Read-only access: Editor permission required to rename)")

        if item.is_folder:
            clean_name = new_name.strip()
            if not clean_name or ".." in new_name or "/" in new_name or "\\" in new_name or "\0" in new_name:
                raise SecurityViolationError("የተከለከለ የአቃፊ ስም (Prohibited path characters in folder name)")
        else:
            clean_name = validate_file_security(new_name)

        # Duplicate check under same parent
        existing = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.parent_id == item.parent_id,
            FileItem.name == clean_name,
            FileItem.id != item.id,
            FileItem.is_deleted == False,
        ).first()

        if existing:
            raise FileItemConflictError(f"በዚህ አቃፊ ውስጥ በተመሳሳይ ስም '{clean_name}' የተመዘገበ ፋይል አለ")

        old_name = item.name
        item.name = clean_name

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.UPLOAD,
            target_type="FOLDER" if item.is_folder else "FILE",
            target_id=item.id,
            target_name=item.name,
            details={"action": "RENAME", "old_name": old_name, "new_name": clean_name}
        )
        db.add(audit)
        db.commit()
        db.refresh(item)

        # Update Module 10 Search Engine Index on file rename
        if not item.is_folder:
            try:
                from app.services.search_service import SearchService
                SearchService.index_file(db, item.id)
            except Exception:
                pass

        return cls.to_file_response(db, item)

    @classmethod
    def _collect_descendant_ids(cls, db: Session, org_id: uuid.UUID, root_id: uuid.UUID) -> List[FileItem]:
        """BFS traversal to collect all items in a folder subtree."""
        collected: List[FileItem] = []
        queue = deque([root_id])

        while queue:
            current_parent = queue.popleft()
            children = db.query(FileItem).filter(
                FileItem.organization_id == org_id,
                FileItem.parent_id == current_parent
            ).all()

            for child in children:
                collected.append(child)
                if child.is_folder:
                    queue.append(child.id)

        return collected

    @classmethod
    def soft_delete_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        actor: User
    ) -> int:
        """
        Moves item to Recycle Bin with Cascading Soft-Delete:
        If target is a folder, all descendant files and subfolders are also marked deleted.
        """
        CapabilityService.verify_organization_write_access(db, org_id)

        root = cls.get_item(db, org_id, item_id, actor)
        cls._verify_lock_unlocked(db, root, actor)

        from app.services.share_service import ShareService
        from app.models.share import SharePermission
        effective = ShareService.resolve_effective_permission(db, root, actor)
        if effective != SharePermission.EDITOR:
            raise DriveAccessDeniedError("ፋይሉን የመሰረዝ ፈቃድ የለዎትም (Read-only access: Editor permission required to delete)")

        now = datetime.now(timezone.utc)

        root.is_deleted = True
        root.deleted_at = now
        root.deleted_by_id = actor.id

        affected_count = 1
        if root.is_folder:
            descendants = cls._collect_descendant_ids(db, org_id, root.id)
            for d in descendants:
                d.is_deleted = True
                d.deleted_at = now
                d.deleted_by_id = actor.id
                affected_count += 1

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.DELETE,
            target_type="FOLDER" if root.is_folder else "FILE",
            target_id=root.id,
            target_name=root.name,
            details={"cascaded_count": affected_count}
        )
        db.add(audit)
        db.commit()
        return affected_count

    @classmethod
    def restore_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        actor: User
    ) -> int:
        """
        Restores an item from Recycle Bin with Cascading Restore:
        Restores root and all its descendant items.
        """
        CapabilityService.verify_organization_write_access(db, org_id)

        root = cls.get_item(db, org_id, item_id, actor, include_deleted=True)
        if not root.is_deleted:
            return 0

        root.is_deleted = False
        root.deleted_at = None
        root.deleted_by_id = None

        restored_count = 1
        if root.is_folder:
            descendants = cls._collect_descendant_ids(db, org_id, root.id)
            for d in descendants:
                d.is_deleted = False
                d.deleted_at = None
                d.deleted_by_id = None
                restored_count += 1

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.UPLOAD,
            target_type="FOLDER" if root.is_folder else "FILE",
            target_id=root.id,
            target_name=root.name,
            details={"action": "RESTORE_FROM_TRASH", "restored_count": restored_count}
        )
        db.add(audit)
        db.commit()
        return restored_count

    @classmethod
    def purge_item(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        actor: User
    ) -> int:
        """
        Permanently purges an item from the database and physically deletes file payload
        if no other record references the same storage payload. Reclaims tenant quota.
        """
        CapabilityService.verify_organization_write_access(db, org_id)

        root = cls.get_item(db, org_id, item_id, actor, include_deleted=True)

        items_to_delete = [root]
        if root.is_folder:
            items_to_delete.extend(cls._collect_descendant_ids(db, org_id, root.id))

        total_freed_bytes = 0

        # Purge leaves first, then folders
        for item in reversed(items_to_delete):
            if not item.is_folder:
                for version in item.versions:
                    # Check if any other FileVersion references the exact same physical storage path
                    other_refs = db.query(FileVersion).filter(
                        FileVersion.storage_path == version.storage_path,
                        FileVersion.id != version.id
                    ).count()

                    if other_refs == 0:
                        storage_provider.delete_payload(version.storage_path)

                total_freed_bytes += item.size_bytes

            db.delete(item)

        # Reclaim quota from organization and department
        if total_freed_bytes > 0:
            TenantService.record_storage_change(db, org_id, -total_freed_bytes, dept_id=root.department_id)

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.DELETE,
            target_type="FOLDER" if root.is_folder else "FILE",
            target_id=root.id,
            target_name=root.name,
            details={"action": "PERMANENT_PURGE", "freed_bytes": total_freed_bytes}
        )
        db.add(audit)
        db.commit()
        return total_freed_bytes

    @classmethod
    def batch_move(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_ids: List[uuid.UUID],
        new_parent_id: Optional[uuid.UUID],
        actor: User
    ) -> BatchMoveResponse:
        """Moves multiple items to a target directory in an atomic batch with error reporting."""
        CapabilityService.verify_organization_write_access(db, org_id)

        moved_count = 0
        failed_count = 0
        details = []

        for item_id in item_ids:
            try:
                cls.move_item(db, org_id, item_id, new_parent_id, actor)
                moved_count += 1
                details.append({"id": str(item_id), "status": "SUCCESS"})
            except Exception as e:
                failed_count += 1
                details.append({"id": str(item_id), "status": "FAILED", "error": str(e)})

        return BatchMoveResponse(
            moved_count=moved_count,
            failed_count=failed_count,
            details=details
        )

    @classmethod
    def batch_delete(
        cls,
        db: Session,
        org_id: uuid.UUID,
        item_ids: List[uuid.UUID],
        permanent: bool,
        actor: User
    ) -> BatchDeleteResponse:
        """Batch soft-delete or permanent purge for multi-item selection."""
        CapabilityService.verify_organization_write_access(db, org_id)

        total_affected = 0
        total_freed = 0

        for item_id in item_ids:
            try:
                if permanent:
                    freed = cls.purge_item(db, org_id, item_id, actor)
                    total_freed += freed
                    total_affected += 1
                else:
                    affected = cls.soft_delete_item(db, org_id, item_id, actor)
                    total_affected += affected
            except Exception:
                continue

        return BatchDeleteResponse(
            affected_count=total_affected,
            freed_bytes=total_freed
        )

    @classmethod
    def get_storage_analytics(
        cls,
        db: Session,
        org_id: uuid.UUID
    ) -> StorageAnalyticsResponse:
        """Computes comprehensive storage utilization breakdown, drive distribution, and top largest files."""
        org = db.query(Organization).filter(Organization.id == org_id).first()
        if not org:
            raise StorageDomainError("ድርጅቱ አልተገኘም (Organization not found)")

        storage_limit_bytes = org.storage_limit_bytes or int(10 * 1024 * 1024 * 1024)
        total_used_bytes = org.used_storage_bytes or 0
        pct = round((total_used_bytes / storage_limit_bytes * 100), 2) if storage_limit_bytes > 0 else 0.0

        personal_bytes = db.query(func.coalesce(func.sum(FileItem.size_bytes), 0)).filter(
            FileItem.organization_id == org_id,
            FileItem.drive_type == DriveType.PERSONAL,
            FileItem.is_deleted == False,
            FileItem.is_folder == False,
        ).scalar() or 0

        company_bytes = db.query(func.coalesce(func.sum(FileItem.size_bytes), 0)).filter(
            FileItem.organization_id == org_id,
            FileItem.drive_type == DriveType.COMPANY,
            FileItem.is_deleted == False,
            FileItem.is_folder == False,
        ).scalar() or 0

        trash_bytes = db.query(func.coalesce(func.sum(FileItem.size_bytes), 0)).filter(
            FileItem.organization_id == org_id,
            FileItem.is_deleted == True,
            FileItem.is_folder == False,
        ).scalar() or 0

        total_files = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.is_folder == False,
            FileItem.is_deleted == False,
        ).count()

        total_folders = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.is_folder == True,
            FileItem.is_deleted == False,
        ).count()

        largest_items = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.is_folder == False,
            FileItem.is_deleted == False,
        ).order_by(FileItem.size_bytes.desc()).limit(5).all()

        top_largest = [
            LargestFileSummary(
                id=item.id,
                name=item.name,
                size_bytes=item.size_bytes,
                drive_type=item.drive_type.value if hasattr(item.drive_type, "value") else str(item.drive_type),
                owner_name=item.owner.full_name if item.owner else None,
                created_at=item.created_at,
                ec_created_at=format_ethiopian_date(item.created_at.date()) if item.created_at else None,
            )
            for item in largest_items
        ]

        return StorageAnalyticsResponse(
            total_used_bytes=total_used_bytes,
            storage_limit_bytes=storage_limit_bytes,
            percentage_used=pct,
            personal_drive_bytes=personal_bytes,
            company_drive_bytes=company_bytes,
            trash_bytes=trash_bytes,
            total_files=total_files,
            total_folders=total_folders,
            top_largest_files=top_largest,
        )

    @classmethod
    def star_item(cls, db: Session, org_id: uuid.UUID, file_id: uuid.UUID, user: User) -> bool:
        """Adds a document or folder to user's favorites (stars)."""
        item = cls.get_item(db, org_id, file_id, user)
        existing = db.query(UserFavorite).filter(
            UserFavorite.user_id == user.id,
            UserFavorite.file_id == item.id,
        ).first()
        if not existing:
            fav = UserFavorite(user_id=user.id, file_id=item.id)
            db.add(fav)
            db.commit()
        return True

    @classmethod
    def unstar_item(cls, db: Session, org_id: uuid.UUID, file_id: uuid.UUID, user: User) -> bool:
        """Removes a document or folder from user's favorites (unstar)."""
        item = cls.get_item(db, org_id, file_id, user)
        existing = db.query(UserFavorite).filter(
            UserFavorite.user_id == user.id,
            UserFavorite.file_id == item.id,
        ).first()
        if existing:
            db.delete(existing)
            db.commit()
        return True

    @classmethod
    def list_starred_items(cls, db: Session, org_id: uuid.UUID, user: User) -> List[FileItemResponse]:
        """Lists all files and folders starred by the current user."""
        items = db.query(FileItem).join(
            UserFavorite, UserFavorite.file_id == FileItem.id
        ).filter(
            UserFavorite.user_id == user.id,
            FileItem.organization_id == org_id,
            FileItem.is_deleted == False,
        ).order_by(UserFavorite.created_at.desc()).all()

        results = []
        for it in items:
            try:
                cls.get_item(db, org_id, it.id, user)
                results.append(cls.to_file_response(db, it, current_user=user))
            except DriveAccessDeniedError:
                continue
        return results

    @classmethod
    def get_recent_items(cls, db: Session, org_id: uuid.UUID, user: User, limit: int = 20) -> List[RecentFileItemResponse]:
        """
        Retrieves user's recent file activity feed with action descriptions and Amharic localization.
        """
        action_map = {
            AuditAction.UPLOAD: ("UPLOAD", "ተሰቅሏል / ተቀይሯል"),
            AuditAction.VIEW: ("VIEW", "ተመልክቷል"),
            AuditAction.DOWNLOAD: ("DOWNLOAD", "ተወስዷል"),
            AuditAction.LOCK: ("LOCK", "ተቆልፏል"),
            AuditAction.UNLOCK: ("UNLOCK", "ተለቋል"),
            AuditAction.SHARE: ("SHARE", "ተጋርቷል"),
            AuditAction.DELETE: ("DELETE", "ተሰርዟል"),
            AuditAction.CONFIG_CHANGE: ("CONFIG", "ተስተካክሏል"),
        }

        logs = db.query(AuditLog).filter(
            AuditLog.organization_id == org_id,
            AuditLog.user_id == user.id,
            AuditLog.target_type == "FILE",
        ).order_by(AuditLog.created_at.desc()).limit(limit * 3).all()

        seen_file_ids = set()
        recent_items = []

        for log in logs:
            if not log.target_id or log.target_id in seen_file_ids:
                continue

            file_item = db.query(FileItem).filter(
                FileItem.id == log.target_id,
                FileItem.organization_id == org_id,
                FileItem.is_deleted == False,
            ).first()

            if not file_item:
                continue

            try:
                cls.get_item(db, org_id, file_item.id, user)
            except DriveAccessDeniedError:
                continue

            seen_file_ids.add(log.target_id)
            act_str, act_amharic = action_map.get(
                log.action,
                (str(log.action.value if hasattr(log.action, "value") else log.action), "ተከናውኗል")
            )
            ec_dt = format_ethiopian_date(log.created_at.date()) if log.created_at else None

            recent_items.append(RecentFileItemResponse(
                file=cls.to_file_response(db, file_item, current_user=user),
                last_action=act_str,
                last_action_amharic=act_amharic,
                last_action_at=log.created_at,
                last_action_at_ec=ec_dt,
            ))

            if len(recent_items) >= limit:
                break

        # Supplement with recently updated files accessible to user if needed
        if len(recent_items) < limit:
            fallback_files = db.query(FileItem).filter(
                FileItem.organization_id == org_id,
                FileItem.is_deleted == False,
                FileItem.is_folder == False,
            ).order_by(FileItem.updated_at.desc()).limit(limit * 2).all()

            for f in fallback_files:
                if f.id in seen_file_ids:
                    continue
                try:
                    cls.get_item(db, org_id, f.id, user)
                except DriveAccessDeniedError:
                    continue

                seen_file_ids.add(f.id)
                ec_dt = format_ethiopian_date(f.updated_at.date()) if f.updated_at else None
                recent_items.append(RecentFileItemResponse(
                    file=cls.to_file_response(db, f, current_user=user),
                    last_action="UPDATED",
                    last_action_amharic="የተሻሻለ",
                    last_action_at=f.updated_at,
                    last_action_at_ec=ec_dt,
                ))
                if len(recent_items) >= limit:
                    break

        return recent_items

    @classmethod
    def empty_trash(
        cls,
        db: Session,
        org_id: uuid.UUID,
        actor: User,
        drive_type: Optional[str] = None
    ) -> EmptyTrashResponse:
        """
        Permanently purges all items currently in the Recycle Bin.
        - Org Admin / Super Admin can purge all trashed items (or scoped by drive type).
        - Regular employees can purge their own personal trashed items.
        Physically deletes files if unreferenced and atomically reclaims storage quota.
        """
        CapabilityService.verify_organization_write_access(db, org_id)

        query = db.query(FileItem).filter(
            FileItem.organization_id == org_id,
            FileItem.is_deleted == True,
        )

        if not (actor.is_admin or actor.is_superuser):
            query = query.filter(
                FileItem.owner_id == actor.id,
                FileItem.drive_type == DriveType.PERSONAL,
            )
        elif drive_type:
            drive_enum = DriveType.COMPANY if drive_type.upper() == "COMPANY" else DriveType.PERSONAL
            query = query.filter(FileItem.drive_type == drive_enum)

        trashed_items = query.all()
        if not trashed_items:
            return EmptyTrashResponse(purged_count=0, freed_bytes=0, freed_mb=0.0)

        all_to_purge = []
        seen = set()
        for root in trashed_items:
            if root.id not in seen:
                seen.add(root.id)
                all_to_purge.append(root)
            if root.is_folder:
                for child in cls._collect_descendant_ids(db, org_id, root.id):
                    if child.id not in seen:
                        seen.add(child.id)
                        all_to_purge.append(child)

        total_freed_bytes = 0
        purged_count = 0

        for item in reversed(all_to_purge):
            if not item.is_folder:
                for version in item.versions:
                    other_refs = db.query(FileVersion).filter(
                        FileVersion.storage_path == version.storage_path,
                        FileVersion.id != version.id
                    ).count()
                    if other_refs == 0:
                        storage_provider.delete_payload(version.storage_path)

                total_freed_bytes += item.size_bytes

            db.delete(item)
            purged_count += 1

        if total_freed_bytes > 0:
            TenantService.record_storage_change(db, org_id, -total_freed_bytes)

        audit = AuditLog(
            organization_id=org_id,
            user_id=actor.id,
            action=AuditAction.DELETE,
            target_type="TRASH",
            target_id=org_id,
            target_name="Recycle Bin",
            details={
                "action": "EMPTY_TRASH",
                "purged_count": purged_count,
                "freed_bytes": total_freed_bytes,
            }
        )
        db.add(audit)
        db.commit()

        freed_mb = round(total_freed_bytes / (1024 * 1024), 2)
        return EmptyTrashResponse(
            purged_count=purged_count,
            freed_bytes=total_freed_bytes,
            freed_mb=freed_mb,
        )


