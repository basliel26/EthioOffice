import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.core.security_middleware import rate_limiter
from app.main import app


client = TestClient(app)


def test_production_security_allows_development_defaults():
    dev_settings = Settings(_env_file=None, ENVIRONMENT="development")
    dev_settings.validate_production_security()


def test_production_security_blocks_default_and_short_secrets():
    prod_default = Settings(_env_file=None, ENVIRONMENT="production")
    with pytest.raises(RuntimeError) as exc_info:
        prod_default.validate_production_security()
    msg = str(exc_info.value)
    assert "SECRET_KEY" in msg
    assert "LICENSE_SIGNING_KEY" in msg
    assert "EURO_OFFICE_JWT_SECRET" in msg

    prod_short = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="too-short",
        LICENSE_SIGNING_KEY="also-short",
        EURO_OFFICE_JWT_SECRET="short",
    )
    with pytest.raises(RuntimeError):
        prod_short.validate_production_security()


def test_production_security_blocks_wildcard_cors():
    prod_wildcard = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="a" * 40,
        LICENSE_SIGNING_KEY="b" * 40,
        EURO_OFFICE_JWT_SECRET="c" * 32,
        BACKEND_CORS_ORIGINS=["*"],
    )
    with pytest.raises(RuntimeError) as exc_info:
        prod_wildcard.validate_production_security()
    assert "BACKEND_CORS_ORIGINS" in str(exc_info.value)


def test_production_security_passes_with_strong_secrets():
    prod_ok = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="p" * 40,
        LICENSE_SIGNING_KEY="l" * 40,
        EURO_OFFICE_JWT_SECRET="e" * 32,
        BACKEND_CORS_ORIGINS=["https://office.company.et"],
    )
    prod_ok.validate_production_security()


def test_security_headers_applied_on_api_responses():
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "SAMEORIGIN"
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert "camera=(self)" in (res.headers.get("Permissions-Policy") or "")
    assert "Strict-Transport-Security" not in res.headers


def test_hsts_header_applied_when_forced_or_production_https(monkeypatch):
    monkeypatch.setattr(settings, "FORCE_HSTS", True)
    res_forced = client.get("/api/v1/health")
    assert "max-age=31536000" in (res_forced.headers.get("Strict-Transport-Security") or "")

    monkeypatch.setattr(settings, "FORCE_HSTS", False)
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    res_https_proxy = client.get("/api/v1/health", headers={"X-Forwarded-Proto": "https"})
    assert "max-age=31536000" in (res_https_proxy.headers.get("Strict-Transport-Security") or "")


def test_rate_limiting_enforced_per_client_ip(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_LOGIN_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_PUBLIC_VERIFY_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_WINDOW_SECONDS", 60)

    # First two attempts from client IP A pass through rate limiter (401/404 from handler, not 429)
    for idx in range(2):
        res = client.post(
            "/api/v1/public/links/nonexistent-token/verify",
            json={"password": "test"},
            headers={"X-Forwarded-For": "10.10.10.5"},
        )
        assert res.status_code == 404
        assert res.headers.get("X-RateLimit-Limit") == "2"
        assert res.headers.get("X-RateLimit-Remaining") == str(1 - idx)

    # Third attempt from client IP A triggers HTTP 429 with security + retry headers
    blocked = client.post(
        "/api/v1/public/links/nonexistent-token/verify",
        json={"password": "test"},
        headers={"X-Forwarded-For": "10.10.10.5"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert int(blocked.headers["Retry-After"]) >= 1
    assert blocked.headers.get("X-Content-Type-Options") == "nosniff"

    # Separate client IP B has an independent bucket
    other_ip = client.post(
        "/api/v1/public/links/nonexistent-token/verify",
        json={"password": "test"},
        headers={"X-Forwarded-For": "10.10.10.6"},
    )
    assert other_ip.status_code == 404

    rate_limiter.clear()
