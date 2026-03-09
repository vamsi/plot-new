"""
AI Endpoints
=============
FastAPI routes for AI plot generation, updates, artifacts, and chat.
Includes SSE streaming for real-time generation feedback.
"""

import json
import logging
import asyncio
from datetime import datetime
from app.models.base import utcnow
from typing import Literal, Optional
from uuid import UUID

import anthropic
import openai
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.models.plot import Plot
from app.models.thread import Thread, Message
from app.models.artifact import Artifact
from app.models.generation_job import GenerationJob
from app.models.enum import MessageRole
from app.ai import engine
from app.endpoints.dependencies import PlotDep, PlotWriteDep, TaskWriteDep, TaskDep, ThreadWriteDep, ArtifactDep, require_credits

logger = logging.getLogger("app.ai.endpoints")

router = APIRouter()


async def _generate_thread_title_bg(thread_id, user_id):
    """Fire-and-forget thread title generation with its own DB session."""
    from app.core.database import async_session_maker
    try:
        async with async_session_maker() as db:
            await engine.generate_thread_title(db, thread_id, user_id=user_id)
    except Exception as e:
        logger.warning(f"[AI] Background thread title generation failed for thread_id={thread_id}: {e}")


# =============================================================================
# REQUEST / RESPONSE SCHEMAS
# =============================================================================

class GeneratePlotRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=50000)
    team_size: Optional[int] = Field(None, ge=1, le=100)
    target_date: Optional[str] = None
    stream: bool = Field(default=True, description="If true, stream SSE events")
    complexity: Optional[str] = Field(None, description="Pre-selected complexity: simple, medium, complex, massive")
    intent: Optional[str] = Field(None, description="Pre-selected intent: build, launch, campaign, pipeline, roadmap, ops, event, create, learn, research, travel, personal")
    task_target: Optional[int] = Field(None, ge=5, le=100, description="Target number of tasks to generate")
    output_shape: Optional[str] = Field(None, description="Pre-selected output shape: project, checklist, calendar, schedule, curriculum, comparison, tracker, document")


class UpdatePlotRequest(BaseModel):
    instruction: str = Field(..., min_length=3, max_length=1000)


class GenerateArtifactRequest(BaseModel):
    artifact_type: str = Field(..., description="One of: spreadsheet, document, checklist, email, visual, code")
    title: str = Field(..., min_length=1, max_length=255)
    post_generation_status: Optional[Literal["review", "done"]] = Field(None, description="Task status after generation")


class StartBatchArtifactsRequest(BaseModel):
    post_generation_status: Optional[Literal["review", "done"]] = Field(None, description="Task status after generation")


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000)



class ConfirmOrganizationRequest(BaseModel):
    correction: Optional[str] = Field(None, max_length=2000, description="Optional correction text; null means 'looks good'")


class PlotChatRequest(BaseModel):
    thread_id: str = Field(..., description="Thread UUID for the plot conversation")
    message: str = Field(..., min_length=1, max_length=5000)
    group_scope: Optional[str] = Field(None, description="Limit modifications to tasks in this group (slug)")


class ApplyChangesRequest(BaseModel):
    proposal_id: str
    accepted_indices: list[int] | None = None


class RejectChangesRequest(BaseModel):
    proposal_id: str


class AIPropertyFillRequest(BaseModel):
    task_ids: list[UUID] | None = None  # None = fill all


class CommunicateRequest(BaseModel):
    type: str = Field(..., description="One of: status_update, stakeholder_report, handoff, meeting_agenda, summary")
    audience: str = Field(default="stakeholders", description="Target audience")
    instructions: str = Field(default="", max_length=2000, description="Additional instructions")


class TaskChange(BaseModel):
    id: str
    title: str

class UpdateResult(BaseModel):
    change_type: str
    added_count: int
    removed_count: int
    modified_count: int
    preserved_count: int
    added_tasks: list[TaskChange] = []
    modified_tasks: list[TaskChange] = []
    removed_tasks: list[TaskChange] = []


# =============================================================================
# PLOT GENERATION (with SSE streaming)
# =============================================================================

@router.post("/ai/generate")
async def generate_plot(
    data: GeneratePlotRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("plot_generation"),
):
    """Generate a plot from a natural language prompt."""
    if data.stream:
        return StreamingResponse(
            _stream_generation(
                auth=auth,
                prompt=data.prompt,
                team_size=data.team_size,
                target_date=data.target_date,
                complexity=data.complexity,
                intent=data.intent,
                task_target=data.task_target,
                output_shape=data.output_shape,
            ),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
                "Connection": "keep-alive",
            },
        )
    else:
        plot = await engine.generate_plot(
            db=auth.db,
            user_id=auth.user_id,
            prompt=data.prompt,
            team_size=data.team_size,
            target_date=data.target_date,
            complexity=data.complexity,
            intent=data.intent,
            task_target=data.task_target,
            output_shape=data.output_shape,
        )
        return {"plot_id": str(plot.id), "title": plot.name}


async def _stream_generation(
    auth: AuthContext,
    prompt: str,
    team_size: int | None,
    target_date: str | None,
    complexity: str | None = None,
    intent: str | None = None,
    task_target: int | None = None,
    output_shape: str | None = None,
):
    """SSE generator for plot creation."""
    import uuid
    from app.bgtasks.generation import start_generation, stream_events

    plot_id = None

    try:
        # Create stub plot
        from app.services.key_generator import generate_plot_key
        key = await generate_plot_key(auth.db, prompt[:100])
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
            created_by_id=auth.user_id,
        )
        auth.db.add(stub_plot)
        await auth.db.flush()
        await auth.db.commit()
        plot_id = str(stub_plot.id)

        yield _sse({"type": "plot_created", "data": {"plot_id": plot_id, "key": key}})

        start_generation(
            plot_id=plot_id,
            user_id=auth.user_id,
            prompt=prompt,
            team_size=team_size,
            target_date=target_date,
            complexity=complexity,
            intent=intent,
            task_target=task_target,
            output_shape=output_shape,
        )

        async for event_str in stream_events(plot_id):
            yield event_str

    except Exception as e:
        logger.error(f"[SSE] Stream setup failed: {e}", exc_info=True)
        if plot_id:
            try:
                failed_plot = await auth.db.get(Plot, plot_id)
                if failed_plot and failed_plot.status == "generating":
                    failed_plot.status = "failed"
                    await auth.db.commit()
            except Exception:
                logger.error(f"[SSE] Failed to mark plot {plot_id} as failed", exc_info=True)
        yield _sse({"type": "error", "message": str(e)})


# =============================================================================
# ORGANIZATION CONFIRMATION (during generation)
# =============================================================================

@router.post("/ai/generate/{plot_id}/confirm-organization")
async def confirm_generation_organization(
    plot_id: str,
    data: ConfirmOrganizationRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("plot_generation"),
):
    """Confirm or correct proposed organization during plot generation."""
    from app.bgtasks.generation import confirm_organization, get_task

    logger.info(f"[ConfirmOrg] plot_id={plot_id}, correction={'yes' if data.correction else 'no'}")

    # Verify plot exists and belongs to user
    plot = await auth.db.get(Plot, plot_id)
    if not plot or plot.created_by_id != auth.user_id:
        logger.warning(f"[ConfirmOrg] Plot not found or not owned: plot_id={plot_id}")
        raise HTTPException(status_code=404, detail="Plot not found")
    if plot.status != "generating":
        logger.warning(f"[ConfirmOrg] Plot not generating: plot_id={plot_id}, status={plot.status}")
        raise HTTPException(status_code=400, detail=f"Plot is not currently generating (status: {plot.status})")

    task = get_task(plot_id)
    if not task:
        logger.warning(f"[ConfirmOrg] No active generation task: plot_id={plot_id}")
        raise HTTPException(status_code=400, detail="No active generation task for this plot")

    success = confirm_organization(plot_id, correction=data.correction)
    if not success:
        logger.warning(f"[ConfirmOrg] Task not awaiting confirmation: plot_id={plot_id}, task.done={task.done}")
        raise HTTPException(status_code=400, detail="Generation task is not awaiting confirmation")

    logger.info(f"[ConfirmOrg] Success: plot_id={plot_id}")
    return {"status": "confirmed", "corrected": data.correction is not None}


# =============================================================================
# PLOT UPDATE
# =============================================================================

@router.post("/ai/plots/{plot_id}/update", response_model=UpdateResult)
async def update_plot(
    plot: PlotWriteDep,
    data: UpdatePlotRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("plot_update"),
):
    """Surgically update an existing plot based on a natural language instruction."""
    diff = await _run_ai_operation(
        engine.update_plot(db=auth.db, plot_id=plot.id, instruction=data.instruction, user_id=auth.user_id),
        plot_id=plot.id,
    )
    return UpdateResult(**diff)


# =============================================================================
# PLOT CHAT (persistent thread-based plot updates)
# =============================================================================

@router.post("/ai/plots/{plot_id}/chat")
async def plot_chat(
    plot: PlotWriteDep,
    data: PlotChatRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("plot_chat"),
):
    """Send a message in a plot thread. Routes to read/modify/clarify (SSE stream)."""
    # Verify thread belongs to this plot
    thread_id = UUID(data.thread_id) if isinstance(data.thread_id, str) else data.thread_id
    result = await auth.db.execute(
        select(Thread).where(Thread.id == thread_id, Thread.plot_id == plot.id)
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    # Save user message before starting stream
    user_msg = Message(
        thread_id=thread_id,
        role=MessageRole.USER,
        content=data.message,
        user_id=auth.user_id,
    )
    auth.db.add(user_msg)
    await auth.db.flush()
    await auth.db.refresh(user_msg)

    async def _stream():
        chat_result = None
        try:
            async for event in engine.plot_chat_stream(
                db=auth.db,
                plot_id=plot.id,
                thread_id=thread_id,
                user_id=auth.user_id,
                message=data.message,
                group_scope=data.group_scope,
            ):
                event_type = event.get("type")

                if event_type == "text_delta":
                    yield _sse(event)
                elif event_type == "intent":
                    yield _sse(event)
                elif event_type == "response":
                    # Non-streamable response — forward as-is
                    chat_result = event
                    yield _sse(event)
                elif event_type == "done":
                    # Final event from engine — save assistant message
                    if chat_result is None:
                        chat_result = event.get("result", {})

                    response_type = chat_result.get("response_type", "read")
                    content = chat_result.get("content", "")

                    extra_data = {"response_type": response_type}
                    if response_type == "proposal" and chat_result.get("proposal"):
                        extra_data["proposal"] = chat_result["proposal"]
                    if response_type == "clarification" and chat_result.get("clarification"):
                        extra_data["clarification"] = chat_result["clarification"]
                    if response_type == "skill_result" and chat_result.get("skill_result"):
                        extra_data["skill_result"] = chat_result["skill_result"]

                    assistant_msg = Message(
                        thread_id=thread_id,
                        role=MessageRole.ASSISTANT,
                        content=content,
                        extra_data=extra_data,
                    )
                    auth.db.add(assistant_msg)
                    await auth.db.flush()
                    await auth.db.refresh(assistant_msg)

                    if response_type == "proposal":
                        extra_data["proposal_id"] = str(assistant_msg.id)
                        from sqlalchemy.orm.attributes import flag_modified
                        assistant_msg.extra_data = extra_data
                        flag_modified(assistant_msg, "extra_data")

                    await auth.db.commit()
                    await auth.db.refresh(assistant_msg)

                    yield _sse({
                        "type": "done",
                        "message": {
                            "id": str(assistant_msg.id),
                            "role": "assistant",
                            "content": assistant_msg.content,
                            "extra_data": assistant_msg.extra_data,
                            "thread_id": str(thread_id),
                            "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
                            "thread_title": None,
                        },
                        "response_type": response_type,
                    })

        except Exception as e:
            logger.error(f"[AI] Plot chat stream error for plot_id={plot.id}: {e}", exc_info=True)
            yield _sse({"type": "error", "message": str(e)})

        # Fire-and-forget thread title generation after stream completes
        if not thread.title:
            asyncio.create_task(_generate_thread_title_bg(thread_id, auth.user_id))

    return StreamingResponse(
        _stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


# =============================================================================
# APPLY / REJECT CHANGES
# =============================================================================

@router.post("/ai/plots/{plot_id}/apply-changes", response_model=UpdateResult)
async def apply_changes(
    plot: PlotWriteDep,
    data: ApplyChangesRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Apply a previously proposed set of changes to the plot."""
    # Load the proposal message
    msg_id = UUID(data.proposal_id) if isinstance(data.proposal_id, str) else data.proposal_id
    msg = await auth.db.get(Message, msg_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Proposal message not found")

    extra = msg.extra_data or {}
    if extra.get("response_type") != "proposal":
        raise HTTPException(status_code=400, detail="Message is not a proposal")
    if extra.get("applied"):
        raise HTTPException(status_code=400, detail="Proposal already applied")
    if extra.get("rejected"):
        raise HTTPException(status_code=400, detail="Proposal was rejected")

    proposal = extra.get("proposal")
    if not proposal:
        raise HTTPException(status_code=400, detail="No proposal data found")

    # Apply the changes
    diff = await _run_ai_operation(
        engine.apply_proposal(
            db=auth.db,
            plot_id=plot.id,
            proposal=proposal,
            accepted_indices=data.accepted_indices,
        ),
        plot_id=plot.id,
    )

    # Mark proposal as applied
    extra["applied"] = True
    msg.extra_data = extra
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(msg, "extra_data")
    await auth.db.commit()

    return UpdateResult(**diff)


@router.post("/ai/plots/{plot_id}/reject-changes")
async def reject_changes(
    plot: PlotWriteDep,
    data: RejectChangesRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Reject a previously proposed set of changes."""
    msg_id = UUID(data.proposal_id) if isinstance(data.proposal_id, str) else data.proposal_id
    msg = await auth.db.get(Message, msg_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Proposal message not found")

    extra = msg.extra_data or {}
    if extra.get("response_type") != "proposal":
        raise HTTPException(status_code=400, detail="Message is not a proposal")
    if extra.get("applied"):
        raise HTTPException(status_code=400, detail="Proposal already applied")

    extra["rejected"] = True
    msg.extra_data = extra
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(msg, "extra_data")
    await auth.db.commit()

    return {"status": "rejected"}


# =============================================================================
# GENERATION DEPTH (self-correction)
# =============================================================================

class ChangeDepthRequest(BaseModel):
    generation_depth: Literal["plan", "curate", "produce"] = Field(..., description="One of: plan, curate, produce")


@router.post("/ai/plots/{plot_id}/generation-depth")
async def change_generation_depth(
    data: ChangeDepthRequest,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Change generation_depth on an existing plot.

    If switching TO 'produce', adds a default artifact hint to every task
    that doesn't already have one, so the batch artifact endpoint can
    generate content for all tasks.
    """
    from app.models.task import Task
    from sqlalchemy.orm.attributes import flag_modified

    # Read current depth
    settings = dict(plot.settings or {})
    classification = dict(settings.get("classification", {}))
    old_depth = classification.get("generation_depth", "plan")

    if old_depth == data.generation_depth:
        return {"generation_depth": old_depth, "hints_added": 0, "status": "unchanged"}

    # Update classification
    classification["generation_depth"] = data.generation_depth
    classification["content_mode"] = data.generation_depth in ("curate", "produce")
    settings["classification"] = classification
    plot.settings = settings
    flag_modified(plot, "settings")

    hints_added = 0

    # If switching TO produce, ensure every task has an artifact hint
    if data.generation_depth == "produce":
        result = await auth.db.execute(
            select(Task).where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
        )
        tasks = result.scalars().all()
        for task in tasks:
            suggestions = dict(task.ai_suggestions or {})
            hints = suggestions.get("artifact_hints", [])
            if not hints:
                # Synthesize a default artifact hint from the task title
                suggestions["artifact_hints"] = [
                    {"type": "document", "title": task.title}
                ]
                task.ai_suggestions = suggestions
                flag_modified(task, "ai_suggestions")
                hints_added += 1

    await auth.db.commit()

    return {
        "generation_depth": data.generation_depth,
        "hints_added": hints_added,
        "status": "updated",
    }


# =============================================================================
# BATCH ARTIFACT GENERATION
# =============================================================================

@router.post("/ai/plots/{plot_id}/generate-artifacts")
async def start_batch_artifacts(
    plot: PlotWriteDep,
    data: StartBatchArtifactsRequest = StartBatchArtifactsRequest(),
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("artifact"),
):
    """Start background generation of all suggested artifacts for a plot."""
    from app.bgtasks.artifacts import start_batch, get_task, count_pending_artifacts

    # Check if already running
    existing = get_task(str(plot.id))
    if existing and not existing.done:
        return {
            "task_id": str(plot.id),
            "job_id": str(existing.job_id) if existing.job_id else None,
            "total": existing.total,
            "status": "already_running",
        }

    # Count pending hints
    total = await count_pending_artifacts(str(plot.id))
    if total == 0:
        return {
            "task_id": str(plot.id),
            "job_id": None,
            "total": 0,
            "status": "no_hints",
        }

    # Launch background task (creates GenerationJob + placeholder artifacts atomically)
    job, task = await start_batch(
        plot_id=str(plot.id),
        user_id=auth.user_id,
        db=auth.db,
        post_generation_status=data.post_generation_status,
    )

    return {
        "task_id": str(plot.id),
        "job_id": str(job.id),
        "total": total,
        "status": "started",
    }


@router.get("/ai/plots/{plot_id}/generate-artifacts/stream")
async def stream_batch_artifacts(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """Stream SSE events for batch artifact generation progress."""
    from app.bgtasks.artifacts import stream_events

    return StreamingResponse(
        stream_events(str(plot.id)),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


# =============================================================================
# ARTIFACT GENERATION
# =============================================================================

@router.post("/ai/tasks/{task_id}/artifact", status_code=201)
async def generate_artifact(
    task: TaskWriteDep,
    data: GenerateArtifactRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("artifact"),
):
    """Generate an AI artifact for a task."""
    now = utcnow()

    # Create a GenerationJob for tracking on the Generations page
    job = GenerationJob(
        plot_id=task.plot_id,
        created_by_id=auth.user_id,
        status="running",
        total_artifacts=1,
        started_at=now,
        last_heartbeat_at=now,
        state_log=[{"ts": now.isoformat(), "to": "running", "reason": "single_artifact"}],
    )
    auth.db.add(job)
    await auth.db.flush()

    try:
        artifact = await engine.generate_artifact(
            db=auth.db,
            task_id=task.id,
            user_id=auth.user_id,
            artifact_type=data.artifact_type,
            artifact_title=data.title,
            from_suggestion=True,
            suggestion_title=data.title,
        )

        # Mark job completed and link artifact
        finished = utcnow()
        job.status = "completed"
        job.completed_artifacts = 1
        job.finished_at = finished
        job.state_log = [*job.state_log, {"ts": finished.isoformat(), "to": "completed", "reason": "single_artifact"}]
        artifact.generation_job_id = job.id

        # Update task status if requested
        if data.post_generation_status in ("review", "done"):
            if task.status not in ("review", "done"):
                task.status = data.post_generation_status

        await auth.db.commit()

        return {
            "id": str(artifact.id),
            "title": artifact.title,
            "artifact_type": artifact.artifact_type.value,
            "content": artifact.content,
            "type_label": artifact.type_label,
            "type_color": artifact.type_color,
        }
    except Exception:
        # Mark job failed
        finished = utcnow()
        job.status = "failed"
        job.failed_artifacts = 1
        job.finished_at = finished
        job.error = "Artifact generation failed"
        job.state_log = [*job.state_log, {"ts": finished.isoformat(), "to": "failed", "reason": "single_artifact"}]
        await auth.db.commit()
        raise


# =============================================================================
# CHAT
# =============================================================================

@router.post("/ai/threads/{thread_id}/chat")
async def chat(
    thread: ThreadWriteDep,
    data: ChatRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("chat"),
):
    """Send a message and get AI response in a task thread (SSE stream)."""

    async def _stream():
        try:
            async for event in engine.chat_stream(
                db=auth.db,
                thread_id=thread.id,
                user_id=auth.user_id,
                message=data.message,
            ):
                yield _sse(event)
        except Exception as e:
            logger.error(f"[AI] Chat stream error for thread_id={thread.id}: {e}", exc_info=True)
            yield _sse({"type": "error", "message": str(e)})

        # Fire-and-forget thread title generation after stream completes
        if not thread.title:
            asyncio.create_task(_generate_thread_title_bg(thread.id, auth.user_id))

    return StreamingResponse(
        _stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


# =============================================================================
# PROGRESS INSIGHTS
# =============================================================================

@router.post("/ai/plots/{plot_id}/insights")
async def get_progress_insights(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("progress_insights"),
):
    """Generate AI-powered progress insights for a plot."""
    result = await _run_ai_operation(
        engine.get_progress_insights(db=auth.db, plot_id=plot.id, user_id=auth.user_id),
        plot_id=plot.id,
    )
    return result


# =============================================================================
# RESEARCH TASK
# =============================================================================

@router.post("/ai/tasks/{task_id}/research")
async def research_task(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("research_task"),
):
    """Research and enrich a vague task with detailed subtasks and recommendations."""
    result = await _run_ai_operation(
        engine.research_task(db=auth.db, task_id=task.id, user_id=auth.user_id),
        plot_id=task.plot_id,
    )
    return result


# =============================================================================
# REVIEW ARTIFACT
# =============================================================================

@router.post("/ai/artifacts/{artifact_id}/review")
async def review_artifact(
    artifact: ArtifactDep,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("review_artifact"),
):
    """Review an artifact for quality, completeness, and accuracy."""
    # The engine will load task and plot from artifact_id
    result = await _run_ai_operation(
        engine.review_artifact(db=auth.db, artifact_id=artifact.id, user_id=auth.user_id),
        plot_id=artifact.task_id,  # Used only for error logging
    )
    return result


# =============================================================================
# COMMUNICATION
# =============================================================================

@router.post("/ai/plots/{plot_id}/communicate")
async def generate_communication(
    plot: PlotDep,
    data: CommunicateRequest,
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("communication"),
):
    """Draft a professional communication based on plot state."""
    valid_types = {"status_update", "stakeholder_report", "handoff", "meeting_agenda", "summary"}
    if data.type not in valid_types:
        raise HTTPException(status_code=400, detail=f"Invalid type. Must be one of: {', '.join(valid_types)}")

    result = await _run_ai_operation(
        engine.generate_communication(
            db=auth.db,
            plot_id=plot.id,
            user_id=auth.user_id,
            comm_type=data.type,
            audience=data.audience,
            instructions=data.instructions,
        ),
        plot_id=plot.id,
    )
    return result


# =============================================================================
# AI PROPERTY FILL
# =============================================================================

@router.post("/ai/plots/{plot_id}/properties/{property_id}/fill")
async def ai_fill_property(
    plot: PlotWriteDep,
    property_id: UUID,
    data: AIPropertyFillRequest = AIPropertyFillRequest(),
    auth: AuthContext = Depends(require_auth),
    _credits: None = require_credits("ai_property_fill"),
):
    """Fill empty property values across tasks using AI."""
    from sqlalchemy.orm import selectinload
    from app.models.property_definition import PropertyDefinition
    from app.models.property_value import PropertyValue
    from app.models.task import Task

    # Load property definition with options
    result = await auth.db.execute(
        select(PropertyDefinition)
        .options(selectinload(PropertyDefinition.options))
        .where(
            PropertyDefinition.id == property_id,
            PropertyDefinition.plot_id == plot.id,
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found")

    if prop_def.property_type.value == "person":
        raise HTTPException(status_code=400, detail="AI fill is not supported for person properties")

    # Load all non-trashed tasks with property values
    tasks_result = await auth.db.execute(
        select(Task)
        .options(
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
        )
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
    )
    tasks = list(tasks_result.scalars().all())

    if not tasks:
        return {"created_options": None, "values": {}, "total_filled": 0, "total_skipped": 0}

    result = await _run_ai_operation(
        engine.ai_fill_property_values(
            db=auth.db,
            plot=plot,
            property_def=prop_def,
            tasks=tasks,
            user_id=auth.user_id,
            task_ids=[UUID(str(tid)) for tid in data.task_ids] if data.task_ids else None,
        ),
        plot_id=plot.id,
    )
    return result


# =============================================================================
# HELPERS
# =============================================================================

async def _run_ai_operation(coro, plot_id):
    """Execute an AI coroutine with standard error handling.

    Raises appropriate HTTPExceptions for timeout, API errors,
    validation errors, and unexpected failures.
    """
    try:
        return await coro
    except asyncio.TimeoutError:
        logger.error(f"[AI] Operation timed out for plot_id={plot_id}")
        raise HTTPException(
            status_code=504,
            detail="AI request timed out. Please try again with a simpler instruction."
        )
    except (anthropic.APIError, openai.APIError) as e:
        logger.error(f"[AI] LLM API error for plot_id={plot_id}: {e}")
        raise HTTPException(
            status_code=502,
            detail=f"AI service error: {e.message if hasattr(e, 'message') else str(e)}"
        )
    except ValueError as e:
        logger.error(f"[AI] Validation error for plot_id={plot_id}: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"[AI] Unexpected error for plot_id={plot_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to process AI request. Please try again."
        )


def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
