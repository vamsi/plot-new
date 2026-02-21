"""FastAPI application entry point."""
import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings
from app.core.database import init_db, close_db
from app.endpoints import router as api_router
from app.middlewares.rate_limit import resource_rate_limiter


class ResourceRateLimitMiddleware(BaseHTTPMiddleware):
    """Rate-limit API requests per user."""

    # Paths exempt from resource rate limiting (auth and user management)
    _EXEMPT_PREFIXES = ("/api/auth/", "/api/users/", "/api/ai/preview/", "/health")

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path.startswith("/api/") and not any(path.startswith(p) for p in self._EXEMPT_PREFIXES):
            if request.method in ("POST", "PATCH", "PUT", "DELETE"):
                await resource_rate_limiter.check_write(request)
            else:
                await resource_rate_limiter.check_read(request)

        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to all responses."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)

        # Prevent clickjacking
        response.headers["X-Frame-Options"] = "DENY"

        # Prevent MIME type sniffing
        response.headers["X-Content-Type-Options"] = "nosniff"

        # XSS protection (legacy browsers)
        response.headers["X-XSS-Protection"] = "1; mode=block"

        # Referrer policy
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        # Content Security Policy (adjust as needed)
        if not settings.DEBUG:
            response.headers["Content-Security-Policy"] = "default-src 'self'"

        # Strict Transport Security (only in production with HTTPS)
        if not settings.DEBUG:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

        # Permissions Policy
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"

        return response


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager."""
    # Configure structured logging
    logging.basicConfig(
        level=logging.INFO if settings.DEBUG else logging.WARNING,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    )
    # Startup
    await init_db()
    # Seed integration providers
    from app.core.database import async_session_maker
    from app.fixtures.integration_providers import seed_providers
    async with async_session_maker() as db:
        await seed_providers(db)

    # Start background cleanup task for expired preview plots
    cleanup_task = asyncio.create_task(_cleanup_expired_previews())

    yield

    # Shutdown
    cleanup_task.cancel()
    try:
        await cleanup_task
    except asyncio.CancelledError:
        pass
    await close_db()


async def _cleanup_expired_previews():
    """Periodically delete unclaimed preview plots that have expired."""
    from sqlalchemy import delete
    from app.core.database import async_session_maker
    from app.models.plot import Plot

    logger = logging.getLogger("app.preview_cleanup")

    while True:
        await asyncio.sleep(600)  # every 10 minutes
        try:
            async with async_session_maker() as db:
                result = await db.execute(
                    delete(Plot).where(
                        Plot.preview_token.isnot(None),
                        Plot.preview_expires_at < datetime.utcnow(),
                    )
                )
                if result.rowcount > 0:
                    await db.commit()
                    logger.info(f"Cleaned up {result.rowcount} expired preview plots")
        except Exception as e:
            logger.warning(f"Preview cleanup error: {e}")


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="AI-powered project planning API",
        docs_url="/docs" if settings.DEBUG else None,  # Disable docs in production
        redoc_url="/redoc" if settings.DEBUG else None,
        openapi_url="/openapi.json" if settings.DEBUG else None,
        lifespan=lifespan,
    )

    # Middleware order matters! Added in reverse order of execution.
    # CORS must be added LAST so it runs FIRST (handles preflight OPTIONS requests)

    # Resource rate limiting (per-user, all API routes except auth/users)
    app.add_middleware(ResourceRateLimitMiddleware)

    # Security headers middleware
    app.add_middleware(SecurityHeadersMiddleware)

    # CORS middleware - MUST be last (runs first) to handle preflight requests
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"],
        max_age=600,
    )

    # Include API routes (removed /v1 prefix as requested)
    app.include_router(api_router, prefix="/api")

    # Health check endpoints (outside /api prefix for simpler probe config)
    from app.endpoints.health import router as health_router
    app.include_router(health_router)

    @app.get("/health")
    async def health_check():
        """Simple health/liveness probe."""
        return {"status": "healthy", "version": settings.APP_VERSION}

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        workers=settings.WORKERS,
    )
