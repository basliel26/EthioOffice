"""
EthioOffice Backup, Integrity Verification & Disaster Recovery CLI.

Creates verified snapshot bundles containing:
  - PostgreSQL logical dump (pg_dump custom format)
  - Compressed storage_data archive (.tar.gz)
  - manifest.json with SHA-256 digests and sizes for every artifact
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import unquote, urlparse

from app.core.config import settings


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _parse_pg_env(database_url: str) -> tuple[dict[str, str], dict[str, str]]:
    """Extracts sanitized pg_dump/pg_restore connection args and PGPASSWORD env."""
    normalized = database_url.replace("postgresql+psycopg2://", "postgresql://", 1)
    parsed = urlparse(normalized)
    if not parsed.scheme.startswith("postgres"):
        raise ValueError(f"Unsupported database URL scheme for PostgreSQL backup: {parsed.scheme}")

    conn_args = {
        "host": parsed.hostname or "localhost",
        "port": str(parsed.port or 5432),
        "user": unquote(parsed.username or "postgres"),
        "dbname": parsed.path.lstrip("/") or "ethiooffice",
    }
    env = os.environ.copy()
    if parsed.password:
        env["PGPASSWORD"] = unquote(parsed.password)
    return conn_args, env


def _archive_storage(storage_root: Path, archive_path: Path) -> int:
    storage_root.mkdir(parents=True, exist_ok=True)
    file_count = 0
    with tarfile.open(archive_path, "w:gz") as tar:
        for entry in sorted(storage_root.rglob("*")):
            rel = entry.relative_to(storage_root)
            tar.add(entry, arcname=str(rel), recursive=False)
            if entry.is_file():
                file_count += 1
    return file_count


def _safe_extract_tar(archive_path: Path, destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    dest_resolved = destination.resolve()
    with tarfile.open(archive_path, "r:gz") as tar:
        members = tar.getmembers()
        for member in members:
            target_path = (destination / member.name).resolve()
            if target_path != dest_resolved and dest_resolved not in target_path.parents:
                raise ValueError(f"Unsafe path traversal detected in archive member: {member.name}")
        tar.extractall(destination, members=members, filter="data")


def create_backup(
    output_dir: Path,
    database_url: Optional[str] = None,
    storage_root: Optional[Path] = None,
    skip_db: bool = False,
) -> Path:
    db_uri = database_url or settings.SQLALCHEMY_DATABASE_URI
    src_storage = Path(storage_root or settings.STORAGE_ROOT).resolve()

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    snapshot_dir = output_dir.resolve() / f"ethiooffice_backup_{timestamp}"
    snapshot_dir.mkdir(parents=True, exist_ok=True)

    artifacts: Dict[str, Dict[str, Any]] = {}

    if not skip_db:
        pg_dump_bin = shutil.which("pg_dump")
        if not pg_dump_bin:
            raise RuntimeError("pg_dump executable not found in PATH")
        conn_args, env = _parse_pg_env(db_uri)
        dump_file = snapshot_dir / "database.dump"
        cmd = [
            pg_dump_bin,
            "--format=custom",
            "--no-owner",
            "--no-acl",
            "-h",
            conn_args["host"],
            "-p",
            conn_args["port"],
            "-U",
            conn_args["user"],
            "-f",
            str(dump_file),
            conn_args["dbname"],
        ]
        subprocess.run(cmd, env=env, check=True)
        artifacts["database.dump"] = {
            "sha256": _sha256_file(dump_file),
            "size_bytes": dump_file.stat().st_size,
        }

    storage_archive = snapshot_dir / "storage_data.tar.gz"
    stored_files = _archive_storage(src_storage, storage_archive)
    artifacts["storage_data.tar.gz"] = {
        "sha256": _sha256_file(storage_archive),
        "size_bytes": storage_archive.stat().st_size,
        "file_count": stored_files,
    }

    manifest = {
        "schema_version": "1.0",
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "environment": settings.ENVIRONMENT,
        "includes_database": not skip_db,
        "artifacts": artifacts,
    }
    manifest_path = snapshot_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return snapshot_dir


def verify_backup(snapshot_dir: Path) -> Dict[str, Any]:
    resolved_dir = snapshot_dir.resolve()
    manifest_path = resolved_dir / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Backup manifest not found: {manifest_path}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    artifacts = manifest.get("artifacts") or {}
    if not artifacts:
        raise ValueError("Backup manifest contains no artifacts")

    for filename, meta in artifacts.items():
        artifact_path = resolved_dir / filename
        if not artifact_path.exists():
            raise FileNotFoundError(f"Missing backup artifact: {filename}")
        actual_size = artifact_path.stat().st_size
        if actual_size != meta.get("size_bytes"):
            raise ValueError(f"Size mismatch for {filename}: expected {meta.get('size_bytes')}, got {actual_size}")
        actual_sha = _sha256_file(artifact_path)
        if actual_sha != meta.get("sha256"):
            raise ValueError(f"SHA-256 checksum mismatch for {filename}")

    return manifest


def restore_backup(
    snapshot_dir: Path,
    database_url: Optional[str] = None,
    storage_root: Optional[Path] = None,
    skip_db: bool = False,
    force: bool = False,
) -> Dict[str, Any]:
    if not force:
        raise RuntimeError("Restore aborted: pass force=True (--yes) to overwrite target data")

    manifest = verify_backup(snapshot_dir)
    resolved_dir = snapshot_dir.resolve()

    if not skip_db and manifest.get("includes_database"):
        pg_restore_bin = shutil.which("pg_restore")
        if not pg_restore_bin:
            raise RuntimeError("pg_restore executable not found in PATH")
        db_uri = database_url or settings.SQLALCHEMY_DATABASE_URI
        conn_args, env = _parse_pg_env(db_uri)
        dump_file = resolved_dir / "database.dump"
        cmd = [
            pg_restore_bin,
            "--clean",
            "--if-exists",
            "--no-owner",
            "--no-acl",
            "-h",
            conn_args["host"],
            "-p",
            conn_args["port"],
            "-U",
            conn_args["user"],
            "-d",
            conn_args["dbname"],
            str(dump_file),
        ]
        subprocess.run(cmd, env=env, check=True)

    storage_archive = resolved_dir / "storage_data.tar.gz"
    if storage_archive.exists():
        dest_storage = Path(storage_root or settings.STORAGE_ROOT).resolve()
        _safe_extract_tar(storage_archive, dest_storage)

    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="EthioOffice Backup & Disaster Recovery CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_backup = sub.add_parser("backup", help="Create a verified DB + storage snapshot")
    p_backup.add_argument("--output-dir", default="./backups", help="Destination directory for snapshot folders")
    p_backup.add_argument("--skip-db", action="store_true", help="Archive storage files only")

    p_verify = sub.add_parser("verify", help="Verify backup manifest checksums")
    p_verify.add_argument("snapshot_dir", help="Path to snapshot directory")

    p_restore = sub.add_parser("restore", help="Verify and restore a snapshot")
    p_restore.add_argument("snapshot_dir", help="Path to snapshot directory")
    p_restore.add_argument("--skip-db", action="store_true", help="Restore storage files only")
    p_restore.add_argument("--yes", action="store_true", help="Confirm overwriting target database and storage files")

    args = parser.parse_args()
    if args.command == "backup":
        snap = create_backup(Path(args.output_dir), skip_db=args.skip_db)
        print(f"Backup created successfully: {snap}")
        return 0
    if args.command == "verify":
        manifest = verify_backup(Path(args.snapshot_dir))
        print(f"Backup verified OK ({len(manifest['artifacts'])} artifacts, created {manifest['created_at_utc']})")
        return 0
    if args.command == "restore":
        restore_backup(Path(args.snapshot_dir), skip_db=args.skip_db, force=args.yes)
        print("Backup restored successfully.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
