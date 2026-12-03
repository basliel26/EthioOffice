import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security_middleware import rate_limiter


@pytest.fixture(autouse=True)
def reset_http_rate_limiter():
    """Keep sliding-window rate limits isolated per test case."""
    rate_limiter.clear()
    yield
    rate_limiter.clear()
