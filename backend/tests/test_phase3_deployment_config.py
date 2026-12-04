import os
import shutil
import subprocess
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).resolve().parents[2]


def test_nginx_spa_and_api_proxy_configuration():
    nginx_conf = (REPO_ROOT / "frontend" / "nginx.conf").read_text(encoding="utf-8")
    assert "location /api/" in nginx_conf
    assert "backend:8000" in nginx_conf
    assert "location /euro-office-server/" in nginx_conf
    assert "eurooffice:80" in nginx_conf
    assert 'Connection "upgrade"' in nginx_conf
    assert "try_files $uri $uri/ /index.html;" in nginx_conf
    assert "client_max_body_size 512M;" in nginx_conf


def test_dockerfiles_and_dockerignore_hardening():
    backend_df = (REPO_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    frontend_df = (REPO_ROOT / "frontend" / "Dockerfile").read_text(encoding="utf-8")
    entrypoint = (REPO_ROOT / "backend" / "docker-entrypoint.sh").read_text(encoding="utf-8")

    assert "USER ethiooffice" in backend_df
    assert "HEALTHCHECK" in backend_df
    assert "alembic upgrade head" in entrypoint
    assert "--proxy-headers" in entrypoint

    assert "nginx.conf" in frontend_df
    assert "EXPOSE 80" in frontend_df
    assert "HEALTHCHECK" in frontend_df

    backend_ignore = (REPO_ROOT / "backend" / ".dockerignore").read_text(encoding="utf-8")
    frontend_ignore = (REPO_ROOT / "frontend" / ".dockerignore").read_text(encoding="utf-8")
    assert ".env" in backend_ignore
    assert "venv" in backend_ignore
    assert "node_modules" in frontend_ignore


def test_compose_files_validate_cleanly():
    if not shutil.which("docker"):
        pytest.skip("docker CLI not available")

    dev_res = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.yml", "config"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    assert 'published: "3000"' in dev_res.stdout
    assert "target: 80" in dev_res.stdout
    assert "BACKEND_INTERNAL_URL: http://backend:8000" in dev_res.stdout

    euro_res = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.euro-office.yml", "config"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    assert "ethiooffice_eurooffice_standalone" in euro_res.stdout

    # Production compose must reject missing mandatory secrets
    prod_missing = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.prod.yml", "config"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
    )
    assert prod_missing.returncode != 0

    # With explicit production environment variables, config resolves cleanly
    prod_env = os.environ.copy()
    prod_env.update(
        {
            "POSTGRES_PASSWORD": "StrongDbPassword123!",
            "SECRET_KEY": "s" * 48,
            "LICENSE_SIGNING_KEY": "l" * 48,
            "EURO_OFFICE_JWT_SECRET": "e" * 32,
            "BACKEND_CORS_ORIGINS": '["https://office.company.et"]',
        }
    )
    prod_ok = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.prod.yml", "config"],
        cwd=str(REPO_ROOT),
        env=prod_env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert "ENVIRONMENT: production" in prod_ok.stdout
    assert 'USE_UNAUTHORIZED_STORAGE: "false"' in prod_ok.stdout
