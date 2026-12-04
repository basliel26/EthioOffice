import math
import threading
import time
from collections import deque
from typing import Deque, Dict, Optional, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse, Response

from app.core.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window HTTP rate limiter keyed by scope + client IP."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[str, Deque[float]] = {}

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check(self, bucket_key: str, max_requests: int, window_seconds: int) -> Tuple[bool, int, int]:
        """
        Records a hit if allowed.
        Returns (allowed, remaining, retry_after_seconds).
        """
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            timestamps = self._buckets.get(bucket_key)
            if timestamps is None:
                timestamps = deque()
                self._buckets[bucket_key] = timestamps

            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= max_requests:
                oldest = timestamps[0]
                retry_after = max(1, int(math.ceil((oldest + window_seconds) - now)))
                return False, 0, retry_after

            timestamps.append(now)
            remaining = max(0, max_requests - len(timestamps))
            return True, remaining, 0


rate_limiter = SlidingWindowRateLimiter()


def extract_client_ip(request: Request) -> str:
    """Extracts client IP honoring the first hop of X-Forwarded-For when behind a proxy."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first_hop = forwarded.split(",")[0].strip()
        if first_hop:
            return first_hop
    return request.client.host if request.client and request.client.host else "unknown"


def resolve_rate_limit_rule(method: str, path: str) -> Optional[Tuple[str, int]]:
    """Returns (bucket_scope, max_requests) if the route is rate-limited, else None."""
    if method.upper() != "POST":
        return None

    api_prefix = settings.API_V1_STR.rstrip("/")
    exact_rules = {
        f"{api_prefix}/auth/login": ("auth_login", settings.RATE_LIMIT_LOGIN_MAX),
        f"{api_prefix}/auth/mfa/verify": ("auth_mfa_verify", settings.RATE_LIMIT_LOGIN_MAX),
        f"{api_prefix}/auth/refresh": ("auth_refresh", settings.RATE_LIMIT_LOGIN_MAX),
        f"{api_prefix}/organizations/provision": ("org_provision", settings.RATE_LIMIT_PROVISION_MAX),
    }
    if path in exact_rules:
        return exact_rules[path]

    if path.startswith(f"{api_prefix}/public/links/") and path.endswith("/verify"):
        return ("public_verify", settings.RATE_LIMIT_PUBLIC_VERIFY_MAX)

    return None


def apply_security_headers(request: Request, response: Response) -> None:
    """Applies baseline HTTP security headers without breaking same-origin camera scans or iframes."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")

    forwarded_proto = request.headers.get("x-forwarded-proto", "").lower()
    is_https = request.url.scheme == "https" or forwarded_proto == "https"
    if settings.FORCE_HSTS or (settings.ENVIRONMENT.strip().lower() == "production" and is_https):
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )


def build_rate_limit_response(limit: int, retry_after: int) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={
            "detail": {
                "code": "RATE_LIMIT_EXCEEDED",
                "message": f"Too many requests. Please try again in {retry_after} seconds.",
            }
        },
        headers={
            "Retry-After": str(retry_after),
            "X-RateLimit-Limit": str(limit),
            "X-RateLimit-Remaining": "0",
        },
    )
