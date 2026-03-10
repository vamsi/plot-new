"""FastAPI application entry point."""
import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import timedelta
from app.models.base import utcnow
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings
from app.core.database import init_db, close_db
from app.endpoints import router as api_router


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
    # Keep third-party SDK chatter from polluting app logs.
    logging.getLogger("openai").setLevel(logging.WARNING)
    logging.getLogger("openai._base_client").setLevel(logging.WARNING)
    # Startup
    await init_db()

    # Register all built-in blocks (artifact types, exporters, chat actions)
    import app.blocks.builtin  # noqa: F401
    # Load JSON-declarative blocks from community directory
    from app.blocks.json_loader import load_community_blocks
    load_community_blocks()

    # Seed integration providers
    from app.core.database import async_session_maker
    from app.fixtures.integration_providers import seed_providers
    async with async_session_maker() as db:
        await seed_providers(db)

    # Recover stale generation jobs from previous server instance
    from app.bgtasks.artifacts import recover_stale_jobs
    await recover_stale_jobs()

    # Recover stale agentic runs from previous server instance
    from app.services.run_orchestrator import recover_stale_runs
    await recover_stale_runs()

    # Start background cleanup task for expired preview plots
    cleanup_task = asyncio.create_task(_cleanup_expired_previews())
    # Start stale generation job reaper
    reaper_task = asyncio.create_task(_reap_stale_generation_jobs())
    # Start automation scheduler for cron-triggered automations
    from app.services.automation_scheduler import scheduler_loop
    scheduler_task = asyncio.create_task(scheduler_loop())

    yield

    # Shutdown
    cleanup_task.cancel()
    reaper_task.cancel()
    scheduler_task.cancel()
    try:
        await cleanup_task
    except asyncio.CancelledError:
        pass
    try:
        await reaper_task
    except asyncio.CancelledError:
        pass
    try:
        await scheduler_task
    except asyncio.CancelledError:
        pass
    await close_db()


async def _reap_stale_generation_jobs():
    """Detect generation jobs whose worker died (no heartbeat for 5 min) and mark failed."""
    from sqlalchemy import select, update, or_, and_, delete
    from app.core.database import async_session_maker
    from app.models.generation_job import GenerationJob
    from app.models.artifact import Artifact

    reaper_logger = logging.getLogger("app.generation_reaper")

    while True:
        await asyncio.sleep(120)  # check every 2 minutes
        try:
            cutoff = utcnow() - timedelta(minutes=5)
            async with async_session_maker() as db:
                # Find running jobs with stale heartbeat
                result = await db.execute(
                    select(GenerationJob).where(
                        GenerationJob.status == "running",
                        or_(
                            GenerationJob.last_heartbeat_at < cutoff,
                            and_(
                                GenerationJob.last_heartbeat_at.is_(None),
                                GenerationJob.started_at < cutoff,
                            ),
                        ),
                    )
                )
                stale_jobs = result.scalars().all()
                for job in stale_jobs:
                    job.status = "failed"
                    job.error = "Worker stopped responding (server crash or restart)"
                    job.finished_at = utcnow()
                    job.state_log = [
                        *(job.state_log or []),
                        {"ts": utcnow().isoformat(), "to": "failed", "reason": "heartbeat_timeout"},
                    ]
                    await db.execute(
                        update(Artifact)
                        .where(
                            Artifact.generation_job_id == job.id,
                            Artifact.generation_status.in_(["pending", "generating"]),
                        )
                        .values(generation_status="failed", generation_error="Worker stopped responding")
                    )
                if stale_jobs:
                    await db.commit()
                    reaper_logger.warning(f"Reaped {len(stale_jobs)} stale generation jobs")

                # Clean up orphaned placeholder artifacts (failed/cancelled with empty content)
                # These are left behind when generation fails or is cancelled.
                await db.execute(
                    delete(Artifact)
                    .where(
                        Artifact.is_generated == False,  # noqa: E712
                        Artifact.generation_status.in_(["failed", "cancelled"]),
                    )
                )

                # Clean up old completed jobs (> 7 days)
                old_cutoff = utcnow() - timedelta(days=7)
                await db.execute(
                    delete(GenerationJob).where(
                        GenerationJob.status.in_(["completed", "cancelled", "failed"]),
                        GenerationJob.finished_at < old_cutoff,
                    )
                )
                await db.commit()
        except Exception as e:
            reaper_logger.warning(f"Stale job reaper error: {e}")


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
                        Plot.preview_expires_at < utcnow(),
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
