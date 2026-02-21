"""Health check endpoints for liveness and readiness probes."""
from fastapi import APIRouter
from sqlalchemy import text

from app.core.database import async_session_maker
from app.core.config import settings

router = APIRouter(prefix="/health", tags=["health"])


@router.get("/ready")
async def readiness():
    """Deep readiness probe — checks database and Redis connectivity."""
    checks: dict = {}

    # Database check
    try:
        async with async_session_maker() as session:
            await session.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception as e:
        checks["database"] = f"error: {str(e)}"

    # Redis check
    try:
        import redis.asyncio as aioredis
        r = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
        await r.ping()
        await r.aclose()
        checks["redis"] = "ok"
    except Exception as e:
        checks["redis"] = f"error: {str(e)}"

    all_ok = all(v == "ok" for v in checks.values())
    return {
        "status": "ok" if all_ok else "degraded",
        "checks": checks,
    }
