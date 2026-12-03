import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from app.core.config import settings
from app.core.security_middleware import (
    apply_security_headers,
    build_rate_limit_response,
    extract_client_ip,
    rate_limiter,
    resolve_rate_limit_rule,
)
from app.api.v1.router import api_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Enforce production secret & CORS policy before serving traffic
    settings.validate_production_security()
    # Ensure storage root directory exists
    os.makedirs(settings.STORAGE_ROOT, exist_ok=True)
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Backend API for EthioOffice - Commercial B2B office collaboration and document management platform.",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    rate_info = None
    if settings.RATE_LIMIT_ENABLED:
        rule = resolve_rate_limit_rule(request.method, request.url.path)
        if rule is not None:
            scope, limit = rule
            client_ip = extract_client_ip(request)
            allowed, remaining, retry_after = rate_limiter.check(
                f"{scope}:{client_ip}",
                max_requests=limit,
                window_seconds=settings.RATE_LIMIT_WINDOW_SECONDS,
            )
            if not allowed:
                blocked_resp = build_rate_limit_response(limit=limit, retry_after=retry_after)
                apply_security_headers(request, blocked_resp)
                return blocked_resp
            rate_info = (limit, remaining)

    response = await call_next(request)
    apply_security_headers(request, response)
    if rate_info is not None:
        response.headers.setdefault("X-RateLimit-Limit", str(rate_info[0]))
        response.headers.setdefault("X-RateLimit-Remaining", str(rate_info[1]))
    return response


# CORS configuration (outermost middleware so error/rate-limit responses keep CORS headers)
if settings.BACKEND_CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Total-Count", "Content-Disposition"],
    )

# Include v1 router
app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/")
async def root():
    return {
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs": f"{settings.API_V1_STR}/docs",
        "health": f"{settings.API_V1_STR}/health"
    }


@app.get("/docs", include_in_schema=False)
async def docs_redirect():
    return RedirectResponse(url=f"{settings.API_V1_STR}/docs")


@app.get("/redoc", include_in_schema=False)
async def redoc_redirect():
    return RedirectResponse(url=f"{settings.API_V1_STR}/redoc")
