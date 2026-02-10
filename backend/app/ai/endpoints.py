"""
AI Endpoints
=============
FastAPI routes for AI plan generation, updates, attachments, and chat.
Includes SSE streaming for real-time generation feedback.

Register this router in your main app:
    from app.ai.endpoints import router as ai_router
    app.include_router(ai_router, prefix="/api/{workspace_slug}", tags=["ai"])
"""

import json
import logging
import asyncio
from typing import Optional
from uuid import UUID

import anthropic
import openai
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.plan import Plan
from app.models.card import Card
from app.models.thread import Thread, Message
from app.models.attachment import Attachment
from app.models.enum import MessageRole
from app.ai import engine

logger = logging.getLogger("app.ai.endpoints")

router = APIRouter()


# =============================================================================
# REQUEST / RESPONSE SCHEMAS
# =============================================================================

class GeneratePlanRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=50000)
    team_size: Optional[int] = Field(None, ge=1, le=100)
    target_date: Optional[str] = None
    budget: Optional[float] = None
    currency: str = "USD"
    stream: bool = Field(default=True, description="If true, stream SSE events")
    # Optional pre-selected values to skip Router agent
    complexity: Optional[str] = Field(None, description="Pre-selected complexity: simple, medium, complex, massive")
    intent: Optional[str] = Field(None, description="Pre-selected intent: build, launch, campaign, pipeline, roadmap, ops, event, create, learn, personal")
    card_target: Optional[int] = Field(None, ge=5, le=100, description="Target number of cards to generate")


class UpdatePlanRequest(BaseModel):
    instruction: str = Field(..., min_length=3, max_length=1000)


class GenerateAttachmentRequest(BaseModel):
    attachment_type: str = Field(..., description="One of: spreadsheet, document, checklist, email, visual, code")
    title: str = Field(..., min_length=1, max_length=255)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000)


class PlanGenerationResult(BaseModel):
    plan_id: str
    title: str
    total_cards: int
    total_hours: float
    duration_days: int
    score: int
    groups: list[str]


class PlanChatRequest(BaseModel):
    thread_id: str = Field(..., description="Thread UUID for the plan conversation")
    message: str = Field(..., min_length=1, max_length=5000)


class CardChange(BaseModel):
    id: str
    title: str

class UpdateResult(BaseModel):
    change_type: str
    added_count: int
    removed_count: int
    modified_count: int
    preserved_count: int
    added_cards: list[CardChange] = []
    modified_cards: list[CardChange] = []
    removed_cards: list[CardChange] = []


# =============================================================================
# PLAN GENERATION (with SSE streaming)
# =============================================================================

@router.post("/ai/generate")
async def generate_plan(
    data: GeneratePlanRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Generate a plan from a natural language prompt.

    If stream=true (default), returns SSE events:
        {"type": "status", "message": "..."}
        {"type": "classification", "data": {...}}
        {"type": "phase", "data": {"name": "...", "slug": "...", "color": "..."}}
        {"type": "card", "data": {"title": "...", "phase": "...", ...}}
        {"type": "complete", "data": {"plan_id": "...", "total_cards": N, ...}}
        {"type": "error", "message": "..."}

    If stream=false, returns the plan directly as JSON.
    """
    workspace.require_write()

    if data.stream:
        return StreamingResponse(
            _stream_generation(
                workspace=workspace,
                prompt=data.prompt,
                team_size=data.team_size,
                target_date=data.target_date,
                budget=data.budget,
                currency=data.currency,
                complexity=data.complexity,
                intent=data.intent,
                card_target=data.card_target,
            ),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
                "Connection": "keep-alive",
            },
        )
    else:
        # Non-streaming: generate and return
        plan = await engine.generate_plan(
            db=workspace.db,
            workspace_id=workspace.workspace_id,
            user_id=workspace.user_id,
            prompt=data.prompt,
            team_size=data.team_size,
            target_date=data.target_date,
            budget=data.budget,
            currency=data.currency,
            complexity=data.complexity,
            intent=data.intent,
            card_target=data.card_target,
        )
        return {"plan_id": str(plan.id), "title": plan.name}


async def _stream_generation(
    workspace: WorkspaceContext,
    prompt: str,
    team_size: int | None,
    target_date: str | None,
    budget: float | None,
    currency: str,
    complexity: str | None = None,
    intent: str | None = None,
    card_target: int | None = None,
):
    """
    SSE generator for plan creation.

    Creates a stub plan, launches generation as a background asyncio task,
    then streams progress events from the task registry. If the client
    disconnects, the background task continues to completion.
    """
    import uuid
    from app.bgtasks.generation import start_generation, stream_events

    plan_id = None

    try:
        # ── Create stub plan ──
        stub_plan = Plan(
            name=prompt[:100],
            slug=str(uuid.uuid4()),
            description=None,
            goal=prompt,
            status="generating",
            is_public=False,
            is_template=False,
            total_cards=0,
            completed_cards=0,
            workspace_id=workspace.workspace_id,
            created_by_id=workspace.user_id,
        )
        workspace.db.add(stub_plan)
        await workspace.db.flush()
        await workspace.db.commit()
        plan_id = str(stub_plan.id)

        # Emit plan_created immediately so the frontend can update the URL
        yield _sse({"type": "plan_created", "data": {"plan_id": plan_id}})

        # Launch background task (runs independently of this HTTP connection)
        start_generation(
            plan_id=plan_id,
            workspace_id=workspace.workspace_id,
            user_id=workspace.user_id,
            prompt=prompt,
            team_size=team_size,
            target_date=target_date,
            budget=budget,
            currency=currency,
            complexity=complexity,
            intent=intent,
            card_target=card_target,
        )

        # Stream events from the background task until it completes.
        # If the client disconnects, this loop stops but the task keeps running.
        async for event_str in stream_events(plan_id):
            yield event_str

    except Exception as e:
        logger.error(f"[SSE] Stream setup failed: {e}", exc_info=True)
        # Mark stub plan as failed (only if error happened before bg task started)
        if plan_id:
            try:
                failed_plan = await workspace.db.get(Plan, plan_id)
                if failed_plan and failed_plan.status == "generating":
                    failed_plan.status = "failed"
                    await workspace.db.commit()
            except Exception:
                logger.error(f"[SSE] Failed to mark plan {plan_id} as failed", exc_info=True)
        yield _sse({"type": "error", "message": str(e)})


# =============================================================================
# PLAN UPDATE
# =============================================================================

@router.post("/ai/plans/{plan_id}/update", response_model=UpdateResult)
async def update_plan(
    plan_id: UUID,
    data: UpdatePlanRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Surgically update an existing plan based on a natural language instruction."""
    workspace.require_write()

    # Verify plan belongs to workspace
    result = await workspace.db.execute(
        select(Plan).where(Plan.id == plan_id, Plan.workspace_id == workspace.workspace_id)
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    try:
        diff = await engine.update_plan(
            db=workspace.db,
            plan_id=plan_id,
            instruction=data.instruction,
        )
        return UpdateResult(**diff)
    except asyncio.TimeoutError:
        logger.error(f"[AI] Plan update timed out for plan_id={plan_id}")
        raise HTTPException(
            status_code=504,
            detail="AI request timed out. Please try again with a simpler instruction."
        )
    except (anthropic.APIError, openai.APIError) as e:
        logger.error(f"[AI] LLM API error for plan_id={plan_id}: {e}")
        raise HTTPException(
            status_code=502,
            detail=f"AI service error: {e.message if hasattr(e, 'message') else str(e)}"
        )
    except ValueError as e:
        logger.error(f"[AI] Validation error for plan_id={plan_id}: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"[AI] Unexpected error for plan_id={plan_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to update plan. Please try again."
        )


# =============================================================================
# PLAN CHAT (persistent thread-based plan updates)
# =============================================================================

@router.post("/ai/plans/{plan_id}/chat")
async def plan_chat(
    plan_id: UUID,
    data: PlanChatRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Send a message in a plan thread. Persists messages and applies plan updates."""
    workspace.require_write()

    # Verify plan belongs to workspace
    result = await workspace.db.execute(
        select(Plan).where(Plan.id == plan_id, Plan.workspace_id == workspace.workspace_id)
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    # Verify thread belongs to this plan
    thread_id = UUID(data.thread_id) if isinstance(data.thread_id, str) else data.thread_id
    result = await workspace.db.execute(
        select(Thread).where(Thread.id == thread_id, Thread.plan_id == plan_id)
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    # Save user message
    user_msg = Message(
        thread_id=thread_id,
        role=MessageRole.USER,
        content=data.message,
        user_id=workspace.user_id,
    )
    workspace.db.add(user_msg)
    await workspace.db.flush()
    await workspace.db.refresh(user_msg)

    try:
        # Run the plan update via the existing surgeon engine
        diff = await engine.update_plan(
            db=workspace.db,
            plan_id=plan_id,
            instruction=data.message,
        )

        # Build assistant response text
        parts = ["I've updated the plan:"]
        if diff["added_count"] > 0:
            parts.append(f"- Added {diff['added_count']} card{'s' if diff['added_count'] > 1 else ''}")
        if diff["modified_count"] > 0:
            parts.append(f"- Modified {diff['modified_count']} card{'s' if diff['modified_count'] > 1 else ''}")
        if diff["removed_count"] > 0:
            parts.append(f"- Removed {diff['removed_count']} card{'s' if diff['removed_count'] > 1 else ''}")
        response_text = "\n".join(parts)

        # Save assistant message with card_changes in extra_data
        assistant_msg = Message(
            thread_id=thread_id,
            role=MessageRole.ASSISTANT,
            content=response_text,
            extra_data={
                "card_changes": {
                    "added": diff.get("added_cards", []),
                    "modified": diff.get("modified_cards", []),
                    "removed": diff.get("removed_cards", []),
                },
                "change_type": diff.get("change_type"),
            },
        )
        workspace.db.add(assistant_msg)
        await workspace.db.commit()
        await workspace.db.refresh(assistant_msg)

        # Generate thread title from first message if not already set
        # Wrapped in try/catch so title generation failure never breaks the chat response
        thread_title = None
        if not thread.title:
            try:
                thread_title = await engine.generate_thread_title(workspace.db, thread_id)
            except Exception as e:
                logger.warning(f"[AI] Thread title generation failed for thread_id={thread_id}: {e}")

        return {
            "message": {
                "id": str(assistant_msg.id),
                "role": "assistant",
                "content": assistant_msg.content,
                "extra_data": assistant_msg.extra_data,
                "thread_id": str(thread_id),
                "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
                "thread_title": thread_title,
            },
            "update_result": {
                "change_type": diff["change_type"],
                "added_count": diff["added_count"],
                "removed_count": diff["removed_count"],
                "modified_count": diff["modified_count"],
                "preserved_count": diff["preserved_count"],
                "added_cards": diff.get("added_cards", []),
                "modified_cards": diff.get("modified_cards", []),
                "removed_cards": diff.get("removed_cards", []),
            },
        }

    except asyncio.TimeoutError:
        logger.error(f"[AI] Plan chat timed out for plan_id={plan_id}")
        raise HTTPException(
            status_code=504,
            detail="AI request timed out. Please try again with a simpler instruction."
        )
    except (anthropic.APIError, openai.APIError) as e:
        logger.error(f"[AI] LLM API error for plan_id={plan_id}: {e}")
        raise HTTPException(
            status_code=502,
            detail=f"AI service error: {e.message if hasattr(e, 'message') else str(e)}"
        )
    except ValueError as e:
        logger.error(f"[AI] Validation error for plan_id={plan_id}: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"[AI] Unexpected error for plan_id={plan_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to update plan. Please try again."
        )


# =============================================================================
# ATTACHMENT GENERATION
# =============================================================================

@router.post("/ai/cards/{card_id}/attachment", status_code=201)
async def generate_attachment(
    card_id: UUID,
    data: GenerateAttachmentRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Generate an AI attachment for a card."""
    workspace.require_write()

    # Verify card belongs to workspace
    from app.models.plan import Plan as PlanModel
    result = await workspace.db.execute(
        select(Card)
        .join(PlanModel, Card.plan_id == PlanModel.id)
        .where(Card.id == card_id, PlanModel.workspace_id == workspace.workspace_id)
    )
    card = result.scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")

    attachment = await engine.generate_attachment(
        db=workspace.db,
        card_id=card_id,
        user_id=workspace.user_id,
        attachment_type=data.attachment_type,
        attachment_title=data.title,
    )

    return {
        "id": str(attachment.id),
        "title": attachment.title,
        "attachment_type": attachment.attachment_type.value,
        "content": attachment.content,
        "type_label": attachment.type_label,
        "type_color": attachment.type_color,
    }


# =============================================================================
# CHAT
# =============================================================================

@router.post("/ai/threads/{thread_id}/chat")
async def chat(
    thread_id: UUID,
    data: ChatRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Send a message and get AI response in a card thread."""
    workspace.require_write()

    # Verify thread belongs to workspace (supports both card-scoped and plan-scoped threads)
    from sqlalchemy import or_
    from app.models.plan import Plan as PlanModel
    result = await workspace.db.execute(
        select(Thread)
        .outerjoin(Card, Thread.card_id == Card.id)
        .join(
            PlanModel,
            or_(
                PlanModel.id == Card.plan_id,
                PlanModel.id == Thread.plan_id,
            ),
        )
        .where(Thread.id == thread_id, PlanModel.workspace_id == workspace.workspace_id)
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    assistant_msg = await engine.chat(
        db=workspace.db,
        thread_id=thread_id,
        user_id=workspace.user_id,
        message=data.message,
    )

    # Generate thread title from first message if not already set
    # Wrapped in try/catch so title generation failure never breaks the chat response
    thread_title = None
    if not thread.title:
        try:
            thread_title = await engine.generate_thread_title(workspace.db, thread_id)
        except Exception as e:
            logger.warning(f"[AI] Thread title generation failed for thread_id={thread_id}: {e}")

    return {
        "id": str(assistant_msg.id),
        "role": "assistant",
        "content": assistant_msg.content,
        "model": assistant_msg.model,
        "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
        "thread_title": thread_title,
    }


# =============================================================================
# HELPERS
# =============================================================================

def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
