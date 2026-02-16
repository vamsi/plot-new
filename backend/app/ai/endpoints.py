"""
AI Endpoints
=============
FastAPI routes for AI plan generation, updates, attachments, and chat.
Includes SSE streaming for real-time generation feedback.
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

from app.core.auth_context import AuthContext, require_auth
from app.models.plan import Plan
from app.models.card import Card
from app.models.thread import Thread, Message
from app.models.attachment import Attachment
from app.models.enum import MessageRole
from app.ai import engine
from app.endpoints.dependencies import PlanDep, PlanWriteDep, CardWriteDep, ThreadWriteDep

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


class ConfirmPhasesRequest(BaseModel):
    correction: Optional[str] = Field(None, max_length=2000, description="Optional correction text; null means 'looks good'")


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
    auth: AuthContext = Depends(require_auth),
):
    """Generate a plan from a natural language prompt."""
    if data.stream:
        return StreamingResponse(
            _stream_generation(
                auth=auth,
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
        plan = await engine.generate_plan(
            db=auth.db,
            workspace_id=None,
            user_id=auth.user_id,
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
    auth: AuthContext,
    prompt: str,
    team_size: int | None,
    target_date: str | None,
    budget: float | None,
    currency: str,
    complexity: str | None = None,
    intent: str | None = None,
    card_target: int | None = None,
):
    """SSE generator for plan creation."""
    import uuid
    from app.bgtasks.generation import start_generation, stream_events

    plan_id = None

    try:
        # Create stub plan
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
            workspace_id=None,
            created_by_id=auth.user_id,
        )
        auth.db.add(stub_plan)
        await auth.db.flush()
        await auth.db.commit()
        plan_id = str(stub_plan.id)

        yield _sse({"type": "plan_created", "data": {"plan_id": plan_id}})

        start_generation(
            plan_id=plan_id,
            workspace_id=None,
            user_id=auth.user_id,
            prompt=prompt,
            team_size=team_size,
            target_date=target_date,
            budget=budget,
            currency=currency,
            complexity=complexity,
            intent=intent,
            card_target=card_target,
        )

        async for event_str in stream_events(plan_id):
            yield event_str

    except Exception as e:
        logger.error(f"[SSE] Stream setup failed: {e}", exc_info=True)
        if plan_id:
            try:
                failed_plan = await auth.db.get(Plan, plan_id)
                if failed_plan and failed_plan.status == "generating":
                    failed_plan.status = "failed"
                    await auth.db.commit()
            except Exception:
                logger.error(f"[SSE] Failed to mark plan {plan_id} as failed", exc_info=True)
        yield _sse({"type": "error", "message": str(e)})


# =============================================================================
# PHASE CONFIRMATION (during generation)
# =============================================================================

@router.post("/ai/generate/{plan_id}/confirm-phases")
async def confirm_generation_phases(
    plan_id: str,
    data: ConfirmPhasesRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Confirm or correct proposed phases during plan generation."""
    from app.bgtasks.generation import confirm_phases, get_task

    logger.info(f"[ConfirmPhases] plan_id={plan_id}, correction={'yes' if data.correction else 'no'}")

    # Verify plan exists and belongs to user
    plan = await auth.db.get(Plan, plan_id)
    if not plan or plan.created_by_id != auth.user_id:
        logger.warning(f"[ConfirmPhases] Plan not found or not owned: plan_id={plan_id}")
        raise HTTPException(status_code=404, detail="Plan not found")
    if plan.status != "generating":
        logger.warning(f"[ConfirmPhases] Plan not generating: plan_id={plan_id}, status={plan.status}")
        raise HTTPException(status_code=400, detail=f"Plan is not currently generating (status: {plan.status})")

    task = get_task(plan_id)
    if not task:
        logger.warning(f"[ConfirmPhases] No active generation task: plan_id={plan_id}")
        raise HTTPException(status_code=400, detail="No active generation task for this plan")

    success = confirm_phases(plan_id, correction=data.correction)
    if not success:
        logger.warning(f"[ConfirmPhases] Task not awaiting confirmation: plan_id={plan_id}, task.done={task.done}")
        raise HTTPException(status_code=400, detail="Generation task is not awaiting confirmation")

    logger.info(f"[ConfirmPhases] Success: plan_id={plan_id}")
    return {"status": "confirmed", "corrected": data.correction is not None}


# =============================================================================
# PLAN UPDATE
# =============================================================================

@router.post("/ai/plans/{plan_id}/update", response_model=UpdateResult)
async def update_plan(
    plan: PlanWriteDep,
    data: UpdatePlanRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Surgically update an existing plan based on a natural language instruction."""
    diff = await _run_ai_operation(
        engine.update_plan(db=auth.db, plan_id=plan.id, instruction=data.instruction),
        plan_id=plan.id,
    )
    return UpdateResult(**diff)


# =============================================================================
# PLAN CHAT (persistent thread-based plan updates)
# =============================================================================

@router.post("/ai/plans/{plan_id}/chat")
async def plan_chat(
    plan: PlanWriteDep,
    data: PlanChatRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Send a message in a plan thread. Persists messages and applies plan updates."""
    # Verify thread belongs to this plan
    thread_id = UUID(data.thread_id) if isinstance(data.thread_id, str) else data.thread_id
    result = await auth.db.execute(
        select(Thread).where(Thread.id == thread_id, Thread.plan_id == plan.id)
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    # Save user message
    user_msg = Message(
        thread_id=thread_id,
        role=MessageRole.USER,
        content=data.message,
        user_id=auth.user_id,
    )
    auth.db.add(user_msg)
    await auth.db.flush()
    await auth.db.refresh(user_msg)

    diff = await _run_ai_operation(
        engine.update_plan(db=auth.db, plan_id=plan.id, instruction=data.message),
        plan_id=plan.id,
    )

    parts = ["I've updated the plan:"]
    if diff["added_count"] > 0:
        parts.append(f"- Added {diff['added_count']} card{'s' if diff['added_count'] > 1 else ''}")
    if diff["modified_count"] > 0:
        parts.append(f"- Modified {diff['modified_count']} card{'s' if diff['modified_count'] > 1 else ''}")
    if diff["removed_count"] > 0:
        parts.append(f"- Removed {diff['removed_count']} card{'s' if diff['removed_count'] > 1 else ''}")
    response_text = "\n".join(parts)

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
    auth.db.add(assistant_msg)
    await auth.db.commit()
    await auth.db.refresh(assistant_msg)

    thread_title = None
    if not thread.title:
        try:
            thread_title = await engine.generate_thread_title(auth.db, thread_id)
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


# =============================================================================
# BATCH ATTACHMENT GENERATION
# =============================================================================

@router.post("/ai/plans/{plan_id}/generate-attachments")
async def start_batch_attachments(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Start background generation of all suggested attachments for a plan."""
    from app.bgtasks.attachments import start_batch, get_task, count_pending_attachments

    # Check if already running
    existing = get_task(str(plan.id))
    if existing and not existing.done:
        return {
            "task_id": str(plan.id),
            "total": existing.total,
            "status": "already_running",
        }

    # Count pending hints
    total = await count_pending_attachments(str(plan.id), auth.user_id)
    if total == 0:
        return {
            "task_id": str(plan.id),
            "total": 0,
            "status": "no_hints",
        }

    # Launch background task
    task = start_batch(plan_id=str(plan.id), user_id=auth.user_id)

    return {
        "task_id": str(plan.id),
        "total": total,
        "status": "started",
    }


@router.get("/ai/plans/{plan_id}/generate-attachments/stream")
async def stream_batch_attachments(
    plan: PlanDep,
    auth: AuthContext = Depends(require_auth),
):
    """Stream SSE events for batch attachment generation progress."""
    from app.bgtasks.attachments import stream_events

    return StreamingResponse(
        stream_events(str(plan.id)),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


# =============================================================================
# ATTACHMENT GENERATION
# =============================================================================

@router.post("/ai/cards/{card_id}/attachment", status_code=201)
async def generate_attachment(
    card: CardWriteDep,
    data: GenerateAttachmentRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Generate an AI attachment for a card."""
    attachment = await engine.generate_attachment(
        db=auth.db,
        card_id=card.id,
        user_id=auth.user_id,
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
    thread: ThreadWriteDep,
    data: ChatRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Send a message and get AI response in a card thread."""
    assistant_msg = await engine.chat(
        db=auth.db,
        thread_id=thread.id,
        user_id=auth.user_id,
        message=data.message,
    )

    # Generate thread title from first message if not already set
    thread_title = None
    if not thread.title:
        try:
            thread_title = await engine.generate_thread_title(auth.db, thread.id)
        except Exception as e:
            logger.warning(f"[AI] Thread title generation failed for thread_id={thread.id}: {e}")

    extra = assistant_msg.extra_data or {}
    return {
        "id": str(assistant_msg.id),
        "role": "assistant",
        "content": assistant_msg.content,
        "model": assistant_msg.model,
        "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
        "thread_title": thread_title,
        "actions": extra.get("actions", []),
    }


# =============================================================================
# HELPERS
# =============================================================================

async def _run_ai_operation(coro, plan_id):
    """Execute an AI coroutine with standard error handling.

    Raises appropriate HTTPExceptions for timeout, API errors,
    validation errors, and unexpected failures.
    """
    try:
        return await coro
    except asyncio.TimeoutError:
        logger.error(f"[AI] Operation timed out for plan_id={plan_id}")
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
            detail="Failed to process AI request. Please try again."
        )


def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
