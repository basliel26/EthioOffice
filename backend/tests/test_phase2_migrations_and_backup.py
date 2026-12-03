import os
import subprocess
import sys
import uuid
from pathlib import Path
from urllib.parse import urlparse, urlunparse

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text

from app.cli.backup_restore import create_backup, restore_backup, verify_backup
from app.core.config import settings


BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_alembic_baseline_revision_present():
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    script = ScriptDirectory.from_config(cfg)
    heads = script.get_heads()
    assert len(heads) == 1
    head_rev = script.get_revision(heads[0])
    assert head_rev is not None
    assert "baseline_schema" in (head_rev.doc or "")


def test_alembic_upgrade_head_and_check_clean_postgres():
    parsed = urlparse(settings.SQLALCHEMY_DATABASE_URI)
    admin_url = urlunparse(parsed._replace(path="/postgres"))
    scratch_db = f"ethiooffice_mig_test_{uuid.uuid4().hex[:8]}"
    scratch_url = urlunparse(parsed._replace(path=f"/{scratch_db}"))

    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as conn:
        conn.execute(text(f"CREATE DATABASE {scratch_db}"))

    env = dict(os.environ, ALEMBIC_DATABASE_URL=scratch_url)
    try:
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=str(BACKEND_DIR),
            env=env,
            check=True,
        )
        subprocess.run(
            [sys.executable, "-m", "alembic", "check"],
            cwd=str(BACKEND_DIR),
            env=env,
            check=True,
        )

        scratch_engine = create_engine(scratch_url)
        tables = set(inspect(scratch_engine).get_table_names())
        scratch_engine.dispose()
        assert {"organizations", "users", "departments", "file_items", "letter_registry", "audit_logs"}.issubset(
            tables
        )
    finally:
        with admin_engine.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {scratch_db} WITH (FORCE)"))
        admin_engine.dispose()


def test_backup_verify_and_restore_roundtrip(tmp_path: Path):
    source_storage = tmp_path / "storage_src"
    nested = source_storage / "org1"
    nested.mkdir(parents=True)
    sample_doc = nested / "memo.txt"
    sample_doc.write_text("EthioOffice verified snapshot payload", encoding="utf-8")

    backups_dir = tmp_path / "backups"
    snapshot_dir = create_backup(backups_dir, storage_root=source_storage, skip_db=True)

    manifest = verify_backup(snapshot_dir)
    assert manifest["artifacts"]["storage_data.tar.gz"]["file_count"] == 1

    restore_target = tmp_path / "storage_restored"
    restore_backup(snapshot_dir, storage_root=restore_target, skip_db=True, force=True)
    assert (restore_target / "org1" / "memo.txt").read_text(encoding="utf-8") == "EthioOffice verified snapshot payload"


def test_backup_tamper_detection_and_force_guard(tmp_path: Path):
    source_storage = tmp_path / "storage_src"
    source_storage.mkdir()
    (source_storage / "doc.bin").write_bytes(b"original-bytes")

    snapshot_dir = create_backup(tmp_path / "backups", storage_root=source_storage, skip_db=True)

    with pytest.raises(RuntimeError, match="force=True"):
        restore_backup(snapshot_dir, storage_root=tmp_path / "dest", skip_db=True, force=False)

    archive_file = snapshot_dir / "storage_data.tar.gz"
    archive_file.write_bytes(b"corrupted-tampered-bytes")

    with pytest.raises(ValueError, match="mismatch"):
        verify_backup(snapshot_dir)
