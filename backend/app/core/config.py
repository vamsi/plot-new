"""Application configuration."""
import secrets
from functools import lru_cache
from typing import List, Literal, Optional
from pydantic_settings import BaseSettings
from pydantic import model_validator


# Default key for development only - will be rejected in production
_DEV_SECRET_KEY = "dev-only-secret-key-do-not-use-in-production"


class Settings(BaseSettings):
    """Application settings."""

    # App
    APP_NAME: str = "Plot API"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False
    ENVIRONMENT: str = "development"

    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    WORKERS: int = 1

    # Database (PostgreSQL only)
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/plot"
    DATABASE_POOL_SIZE: int = 15
    DATABASE_MAX_OVERFLOW: int = 20

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # Security
    # IMPORTANT: Set SECRET_KEY via environment variable in production
    # Generate a secure key with: python -c "import secrets; print(secrets.token_urlsafe(32))"
    SECRET_KEY: str = _DEV_SECRET_KEY
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    ALGORITHM: str = "HS256"

    # Cookie settings for httpOnly JWT storage
    COOKIE_DOMAIN: Optional[str] = None          # None = current domain (works for localhost)
    COOKIE_SECURE: bool = False                   # True in production (HTTPS only)
    COOKIE_SAMESITE: Literal["strict", "lax", "none"] = "lax"
    COOKIE_PATH: str = "/"
    ACCESS_COOKIE_NAME: str = "plot_access"
    REFRESH_COOKIE_NAME: str = "plot_refresh"
    AUTH_INDICATOR_COOKIE: str = "plot_authed"    # Non-httpOnly, lets JS know user is logged in

    @model_validator(mode='after')
    def validate_secret_key_in_production(self) -> 'Settings':
        """Ensure SECRET_KEY is set properly in production."""
        is_production = self.ENVIRONMENT.lower() in ("production", "prod")
        is_default_key = self.SECRET_KEY == _DEV_SECRET_KEY

        if is_production and is_default_key:
            raise ValueError(
                "SECRET_KEY must be set via environment variable in production. "
                "Generate a secure key with: python -c \"import secrets; print(secrets.token_urlsafe(32))\""
            )

        if is_production:
            self.COOKIE_SECURE = True

        if self.COOKIE_SAMESITE == "none" and not self.COOKIE_SECURE:
            raise ValueError(
                "COOKIE_SAMESITE='none' requires COOKIE_SECURE=True. "
                "Browsers reject SameSite=None cookies without the Secure flag."
            )

        if is_default_key and not self.DEBUG:
            import warnings
            warnings.warn(
                "Using default SECRET_KEY. Set SECRET_KEY environment variable for better security.",
                UserWarning
            )

        return self

    @model_validator(mode='after')
    def set_backend_url_default(self) -> 'Settings':
        """Default BACKEND_URL to http://localhost:PORT if not explicitly set."""
        if not self.BACKEND_URL:
            self.BACKEND_URL = f"http://localhost:{self.PORT}"
        return self

    @model_validator(mode='after')
    def fix_database_url(self) -> 'Settings':
        """Auto-fix DATABASE_URL for asyncpg driver prefix."""
        if self.DATABASE_URL.startswith("postgresql://"):
            self.DATABASE_URL = self.DATABASE_URL.replace(
                "postgresql://", "postgresql+asyncpg://", 1
            )
        return self

    # Frontend URL (used for links in emails)
    FRONTEND_URL: str = "http://localhost:5173"

    # Backend URL (used for webhook URLs, etc.)
    # Defaults to http://localhost:{PORT} in development
    BACKEND_URL: str = ""

    # CORS
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173"]

    # LLM Provider: "anthropic" or "openai" (openai covers Baseten, any OpenAI-compatible API)
    LLM_PROVIDER: str = "anthropic"

    # OpenAI
    OPENAI_API_KEY: Optional[str] = None
    OPENAI_MODEL: str = "gpt-4"
    OPENAI_BASE_URL: Optional[str] = None  # Custom base URL (e.g. https://inference.baseten.co/v1)

    # Anthropic
    ANTHROPIC_API_KEY: Optional[str] = None
    ANTHROPIC_MODEL: str = "claude-3-opus-20240229"

    # Fast model for lightweight tasks (intent routing, etc.)
    # Provider-agnostic — e.g. "claude-3-5-haiku-20241022" or "gpt-4o-mini"
    # When None, falls back to the default model.
    LLM_FAST_MODEL: Optional[str] = None
    # Global concurrency guard for outbound LLM API requests (per provider process-wide)
    LLM_MAX_CONCURRENT_REQUESTS: int = 12
    # App-level retry backoff tuning (seconds)
    LLM_RETRY_BASE_DELAY_SECONDS: float = 0.5
    LLM_RETRY_MAX_DELAY_SECONDS: float = 8.0
    # Tool loop safeguards
    LLM_TOOL_MAX_ITERATIONS: int = 12
    LLM_TOOL_MAX_SECONDS: float = 120.0

    # Storage
    STORAGE_BACKEND: str = "local"  # local, s3
    STORAGE_PATH: str = "./uploads"
    S3_BUCKET: Optional[str] = None
    S3_REGION: Optional[str] = None
    AWS_ACCESS_KEY_ID: Optional[str] = None
    AWS_SECRET_ACCESS_KEY: Optional[str] = None

    # Email (Resend)
    RESEND_API_KEY: Optional[str] = None
    EMAIL_FROM: str = "Plot <noreply@plot.app>"

    # Rate limiting
    RATE_LIMIT_PER_MINUTE: int = 60

    # Integration encryption (falls back to SECRET_KEY-derived Fernet key)
    INTEGRATION_ENCRYPTION_KEY: Optional[str] = None

    # Stripe
    STRIPE_SECRET_KEY: Optional[str] = None
    STRIPE_WEBHOOK_SECRET: Optional[str] = None

    # Fernet encryption key for OAuth tokens at rest
    # Generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # If empty, auto-generated at startup (not persistent across restarts — set in production!)
    ENCRYPTION_KEY: str = ""

    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings."""
    return Settings()


settings = get_settings()
