"""Health check endpoints for liveness and readiness probes."""
import time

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


@router.get("/llm")
async def llm_latency():
    """Benchmark LLM provider latency with a tiny structured call.

    Returns timing for a minimal structured output request so you can
    isolate whether Baseten / your LLM provider is the bottleneck.
    """
    from pydantic import BaseModel, Field
    from app.ai.client import LLMClient, fast_llm

    class PingOutput(BaseModel):
        message: str = Field(description="A short greeting")

    results: dict = {
        "provider": settings.LLM_PROVIDER,
    }

    # Test the default LLM client (used for classification, skeletons)
    llm = LLMClient()
    results["default_model"] = llm.model

    t0 = time.monotonic()
    try:
        out = await llm.generate_structured(
            system="You are a ping test. Respond immediately.",
            user="Say hello in one word.",
            output_model=PingOutput,
            max_tokens=64,
            temperature=0.0,
        )
        dur = time.monotonic() - t0
        results["default_latency_s"] = round(dur, 2)
        results["default_response"] = out.message
    except Exception as e:
        dur = time.monotonic() - t0
        results["default_latency_s"] = round(dur, 2)
        results["default_error"] = f"{type(e).__name__}: {e}"

    # Test the fast LLM client (used for enrichment batches)
    is_same = fast_llm is llm
    results["fast_model"] = fast_llm.model
    results["fast_is_same_as_default"] = is_same

    if not is_same:
        t0 = time.monotonic()
        try:
            out = await fast_llm.generate_structured(
                system="You are a ping test. Respond immediately.",
                user="Say hello in one word.",
                output_model=PingOutput,
                max_tokens=64,
                temperature=0.0,
            )
            dur = time.monotonic() - t0
            results["fast_latency_s"] = round(dur, 2)
            results["fast_response"] = out.message
        except Exception as e:
            dur = time.monotonic() - t0
            results["fast_latency_s"] = round(dur, 2)
            results["fast_error"] = f"{type(e).__name__}: {e}"

    return results
