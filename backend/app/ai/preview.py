"""
Preview Endpoints — Anonymous Try-Before-Signup
================================================
Allows unauthenticated users to generate a single plot preview using
the fast model (Haiku). The plot is stored with a unique preview_token
and can be claimed after signup.

Three endpoints:
  POST /ai/preview/generate          — Start anonymous generation (SSE)
  POST /ai/preview/{token}/confirm-organization — Confirm/correct organization
  POST /ai/preview/{token}/claim     — Claim plot after signup (auth required)
"""

import json
import logging
import secrets
import uuid
from datetime import timedelta
from app.models.base import utcnow
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.core.database import async_session_maker
from app.models.plot import Plot
from app.middlewares.rate_limit import preview_rate_limiter

logger = logging.getLogger("app.ai.preview")

router = APIRouter()

# Preview generation is forced to simple complexity (8 tasks, 3 groups)
PREVIEW_COMPLEXITY = "simple"
PREVIEW_EXPIRY_HOURS = 2


# =============================================================================
# SCHEMAS
# =============================================================================

class PreviewGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=1000)
    intent: Optional[str] = Field(None, description="Optional pre-selected intent")


class PreviewConfirmRequest(BaseModel):
    correction: Optional[str] = Field(None, max_length=2000)


class PreviewClaimResponse(BaseModel):
    plot_id: str
    title: str


# =============================================================================
# GENERATE (anonymous SSE)
# =============================================================================

@router.post("/ai/preview/generate")
async def generate_preview(
    data: PreviewGenerateRequest,
    request: Request,
):
    """Generate an anonymous preview plot using the default model."""
    device_id = request.cookies.get("plot_device_id")

    # Check rate limits
    preview_rate_limiter.check(request, device_id)

    # Generate a new device_id if the client doesn't have one yet
    new_device_id = None
    if not device_id:
        new_device_id = secrets.token_urlsafe(32)
        device_id = new_device_id

    response = StreamingResponse(
        _stream_preview_generation(
            request=request,
            prompt=data.prompt,
            intent=data.intent,
            device_id=device_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )

    # Set device cookie (httponly, 24h, samesite=lax)
    if new_device_id:
        response.set_cookie(
            key="plot_device_id",
            value=new_device_id,
            max_age=86400,
            httponly=True,
            samesite="lax",
        )

    return response


async def _stream_preview_generation(
    request: Request,
    prompt: str,
    intent: str | None,
    device_id: str | None,
):
    """SSE generator for anonymous preview generation."""
    from app.bgtasks.generation import start_generation, stream_events

    plot_id = None

    try:
        async with async_session_maker() as db:
            # Generate preview token
            preview_token = secrets.token_urlsafe(48)
            expires_at = utcnow() + timedelta(hours=PREVIEW_EXPIRY_HOURS)

            # Create stub plot (no owner)
            from app.services.key_generator import generate_plot_key
            key = await generate_plot_key(db, prompt[:100])
            stub_plot = Plot(
                name=prompt[:100],
                slug=str(uuid.uuid4()),
                key=key,
                description=None,
                goal=prompt,
                status="generating",
                is_public=False,
                is_template=False,
                total_tasks=0,
                completed_tasks=0,
                created_by_id=None,
                preview_token=preview_token,
                preview_expires_at=expires_at,
            )
            db.add(stub_plot)
            await db.flush()
            await db.commit()
            plot_id = str(stub_plot.id)

        # Record the rate limit hit after successful plot creation
        preview_rate_limiter.record(request, device_id)

        # First event includes preview_token
        yield _sse({
            "type": "plot_created",
            "data": {
                "plot_id": plot_id,
                "key": key,
                "preview_token": preview_token,
            },
        })

        # Start generation with forced simple complexity
        start_generation(
            plot_id=plot_id,
            user_id=None,
            prompt=prompt,
            complexity=PREVIEW_COMPLEXITY,
            intent=intent,
        )

        async for event_str in stream_events(plot_id):
            yield event_str

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Preview] Stream setup failed: {e}", exc_info=True)
        if plot_id:
            try:
                async with async_session_maker() as db:
                    failed_plot = await db.get(Plot, plot_id)
                    if failed_plot and failed_plot.status == "generating":
                        failed_plot.status = "failed"
                        await db.commit()
            except Exception:
                logger.error(f"[Preview] Failed to mark plot {plot_id} as failed", exc_info=True)
        yield _sse({"type": "error", "message": str(e)})


# =============================================================================
# CONFIRM ORGANIZATION (anonymous, by token)
# =============================================================================

@router.post("/ai/preview/{token}/confirm-organization")
async def confirm_preview_organization(
    token: str,
    data: PreviewConfirmRequest,
):
    """Confirm or correct proposed organization during preview generation."""
    from app.bgtasks.generation import confirm_organization

    async with async_session_maker() as db:
        result = await db.execute(
            select(Plot).where(
                Plot.preview_token == token,
                Plot.status == "generating",
            )
        )
        plot = result.scalar_one_or_none()
        if not plot:
            raise HTTPException(status_code=404, detail="Preview not found or already completed")

        plot_id = str(plot.id)

    signalled = confirm_organization(plot_id, correction=data.correction)
    if not signalled:
        raise HTTPException(status_code=409, detail="No active generation to confirm")

    return {"status": "confirmed", "corrected": bool(data.correction)}


# =============================================================================
# CLAIM (requires auth)
# =============================================================================

@router.post("/ai/preview/{token}/claim")
async def claim_preview_plot(
    token: str,
    auth: AuthContext = Depends(require_auth),
):
    """Claim a preview plot after signup. Assigns ownership to the authenticated user."""
    result = await auth.db.execute(
        select(Plot).where(
            Plot.preview_token == token,
            Plot.preview_expires_at > utcnow(),
        )
    )
    plot = result.scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail="Preview not found or expired")

    # Assign ownership
    plot.created_by_id = auth.user_id
    plot.preview_token = None
    plot.preview_expires_at = None
    await auth.db.commit()

    logger.info(f"[Preview] Plot {plot.id} claimed by user {auth.user_id}")

    return PreviewClaimResponse(plot_id=str(plot.id), title=plot.name)


# =============================================================================
# HELPERS
# =============================================================================

def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
