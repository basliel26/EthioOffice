from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import computed_field


DEFAULT_DEV_SECRET_KEY = "ethiooffice-dev-secret-key-change-in-production-12345"
DEFAULT_DEV_LICENSE_KEY = "ethiooffice-offline-licensing-master-key-2026"
DEFAULT_DEV_EURO_OFFICE_SECRET = "euro-office-secret-change-in-production"


class Settings(BaseSettings):
    PROJECT_NAME: str = "EthioOffice API"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"  # "development" | "staging" | "production"

    # Security
    SECRET_KEY: str = DEFAULT_DEV_SECRET_KEY
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day
    LICENSE_SIGNING_KEY: str = DEFAULT_DEV_LICENSE_KEY
    FORCE_HSTS: bool = False

    # HTTP Rate Limiting
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_WINDOW_SECONDS: int = 60
    RATE_LIMIT_LOGIN_MAX: int = 20
    RATE_LIMIT_PUBLIC_VERIFY_MAX: int = 20
    RATE_LIMIT_PROVISION_MAX: int = 10

    # Deployment Topology (Hybrid: On-Premise Intranet vs Cloud SaaS)
    DEPLOYMENT_MODE: str = "ON_PREMISE"  # "ON_PREMISE" | "CLOUD_SAAS"
    ALLOW_PUBLIC_REGISTRATION: bool = False  # False for private intranet servers, True for public cloud
    ORGANIZATION_NAME: Optional[str] = "Wine Technologies"
    
    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:3000",
        "http://192.168.137.53:5173",
        "http://192.168.137.53:5174",
        "http://10.18.113.9",
        "http://10.18.113.13",
        "http://10.18.113.252",
        "http://10.18.113.252:8000",
        "http://10.18.113.252:8001",
        "http://10.18.113.252:8888",
        "http://10.18.113.252:3000",
        "http://10.18.113.190:5173",
        "http://10.18.113.190:5174",
    ]
    
    # Database
    DATABASE_URL: Optional[str] = None
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "ethiooffice"

    @computed_field
    def SQLALCHEMY_DATABASE_URI(self) -> str:
        if self.DATABASE_URL:
            return self.DATABASE_URL
        return f"postgresql+psycopg2://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
    
    # File Storage & Malware / Encryption Hardening
    STORAGE_ROOT: str = "./storage_data"
    MAX_UPLOAD_SIZE_MB: int = 500
    STORAGE_ENCRYPTION_KEY: Optional[str] = None
    CLAMAV_ENABLED: bool = False
    CLAMAV_HOST: str = "127.0.0.1"
    CLAMAV_PORT: int = 3310
    CLAMAV_TIMEOUT_SECONDS: int = 10
    CLAMAV_FAIL_OPEN: bool = False
    
    # Euro-Office / Document Server Integration (100% On-Premise & Offline)
    EURO_OFFICE_URL: str = "http://localhost:80"
    EURO_OFFICE_JWT_SECRET: str = DEFAULT_DEV_EURO_OFFICE_SECRET
    BACKEND_INTERNAL_URL: str = "http://host.docker.internal:8001"

    def validate_production_security(self) -> None:
        """
        Fail fast on startup when running in production with insecure default keys or wildcard CORS.
        """
        if self.ENVIRONMENT.strip().lower() != "production":
            return

        violations: List[str] = []
        if not self.SECRET_KEY or self.SECRET_KEY == DEFAULT_DEV_SECRET_KEY or len(self.SECRET_KEY) < 32:
            violations.append("SECRET_KEY must be overridden with a unique 32+ character secret")
        if (
            not self.LICENSE_SIGNING_KEY
            or self.LICENSE_SIGNING_KEY == DEFAULT_DEV_LICENSE_KEY
            or len(self.LICENSE_SIGNING_KEY) < 32
        ):
            violations.append("LICENSE_SIGNING_KEY must be overridden with a unique 32+ character secret")
        if (
            not self.EURO_OFFICE_JWT_SECRET
            or self.EURO_OFFICE_JWT_SECRET == DEFAULT_DEV_EURO_OFFICE_SECRET
            or len(self.EURO_OFFICE_JWT_SECRET) < 16
        ):
            violations.append("EURO_OFFICE_JWT_SECRET must be overridden with a non-default secret")
        if any(origin.strip() == "*" for origin in self.BACKEND_CORS_ORIGINS):
            violations.append("BACKEND_CORS_ORIGINS cannot include wildcard '*' in production")

        if violations:
            raise RuntimeError(
                "Production startup blocked due to insecure configuration: " + "; ".join(violations)
            )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )


settings = Settings()
