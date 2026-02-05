"""
AI Endpoints
=============
FastAPI routes for AI plan generation, updates, artifacts, and chat.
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

from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.plan import Plan
from app.models.card import Card
from app.models.thread import Thread, Message
from app.models.artifact import Artifact
from app.models.enum import MessageRole
from app.ai import engine
from app.ai.client import FAST_MODEL
from app.ai.agents import (
    RouterAgent,
    ArchitectAgent,
    EnricherAgent,
    SchedulerAgent,
    ValidatorAgent,
)

logger = logging.getLogger("app.ai.endpoints")

router = APIRouter()


# =============================================================================
# REQUEST / RESPONSE SCHEMAS
# =============================================================================

class GeneratePlanRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=2000)
    team_size: Optional[int] = Field(None, ge=1, le=100)
    target_date: Optional[str] = None
    budget: Optional[float] = None
    currency: str = "USD"
    stream: bool = Field(default=True, description="If true, stream SSE events")
    # Optional pre-selected values to skip Router agent
    complexity: Optional[str] = Field(None, description="Pre-selected complexity: simple, medium, complex, massive")
    domain: Optional[str] = Field(None, description="Pre-selected domain: engineering, product, marketing, event, etc.")
    card_target: Optional[int] = Field(None, ge=5, le=100, description="Target number of cards to generate")


class UpdatePlanRequest(BaseModel):
    instruction: str = Field(..., min_length=3, max_length=1000)


class GenerateArtifactRequest(BaseModel):
    artifact_type: str = Field(..., description="One of: spreadsheet, document, checklist, email, visual, code")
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
                domain=data.domain,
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
            domain=data.domain,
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
    domain: str | None = None,
    card_target: int | None = None,
):
    """SSE generator for plan creation — streams progress events."""
    import uuid
    from datetime import date
    from app.ai.schemas import Classification

    try:
        # ── Step 1: Classify ──
        yield _sse({"type": "status", "message": "Understanding your plan..."})
        await asyncio.sleep(0.05)

        # If complexity and domain are pre-selected, skip the Router agent
        if complexity and domain:
            # Build a synthetic classification
            # Determine card/group targets based on complexity
            complexity_targets = {
                "simple": (8, 3),
                "medium": (20, 4),
                "complex": (45, 6),
                "massive": (80, 8),
            }
            default_cards, default_groups = complexity_targets.get(complexity, (20, 4))
            final_card_target = card_target or default_cards

            classification = Classification(
                domain=domain,
                complexity=complexity,
                certainty="high",  # User explicitly selected, so high certainty
                time_horizon_days=30 if complexity == "simple" else 60 if complexity == "medium" else 120,
                is_work=domain not in ("personal", "event.wedding"),
                card_target=final_card_target,
                group_target=default_groups,
                title=prompt[:100],  # Placeholder - Architect will generate better title
                summary=prompt[:200],
                assumptions=[],
            )
            logger.info(f"[SSE] Using pre-selected: domain={domain}, complexity={complexity}, cards={final_card_target}")
        else:
            # Run the Router agent for classification
            router_agent = RouterAgent()
            classification = await router_agent.run(
                prompt=prompt,
                team_size=team_size,
                target_date=target_date,
            )

        yield _sse({
            "type": "classification",
            "data": {
                "domain": classification.domain,
                "complexity": classification.complexity,
                "title": classification.title,
                "summary": classification.summary,
                "card_target": classification.card_target,
                "group_target": classification.group_target,
                "assumptions": classification.assumptions,
            },
        })

        # ── Step 2: Structure ──
        yield _sse({"type": "status", "message": "Structuring the plan..."})
        await asyncio.sleep(0.05)

        architect_agent = ArchitectAgent()
        skeleton = await architect_agent.run(prompt=prompt, classification=classification)

        # Stream phases
        for phase in skeleton.phases:
            yield _sse({
                "type": "phase",
                "data": {"name": phase.name, "slug": phase.slug, "color": phase.color},
            })
            await asyncio.sleep(0.03)

        # ── Step 3: Enrich (Parallelized with fast model) ──
        yield _sse({"type": "status", "message": "Adding details to cards..."})
        await asyncio.sleep(0.05)

        # Use fast model (Haiku) for parallel enrichment - 3-5x faster
        enricher_agent = EnricherAgent(fast_model=FAST_MODEL)
        skeletons_dicts = [s.model_dump() for s in skeleton.cards]
        enriched = await enricher_agent.run(
            prompt=prompt,
            classification=classification,
            skeletons=skeletons_dicts,
        )

        # Stream cards
        for ec in enriched.cards:
            yield _sse({
                "type": "card",
                "data": {
                    "title": ec.title,
                    "phase": ec.phase_slug,
                    "priority": ec.priority,
                    "status": ec.status,
                    "estimate_hours": ec.estimate_hours,
                    "tags": ec.tags,
                },
            })
            await asyncio.sleep(0.04)

        # ── Step 4: Schedule ──
        yield _sse({"type": "status", "message": "Scheduling timeline..."})
        await asyncio.sleep(0.05)

        # Build ID map + deps
        title_to_id = {}
        card_data_list = []
        for ec in enriched.cards:
            card_id = str(uuid.uuid4())
            title_to_id[ec.title.lower().strip()] = card_id
            card_data_list.append({
                "id": card_id,
                "title": ec.title,
                "description": ec.description,
                "phase": ec.phase_slug,
                "order": ec.order,
                "status": ec.status,
                "priority": ec.priority,
                "tags": ec.tags,
                "estimate_hours": ec.estimate_hours,
                "blocked_by_titles": ec.blocked_by_titles,
                "checklist": [i.model_dump() for i in ec.checklist],
                "acceptance_criteria": ec.acceptance_criteria,
                "role": ec.role,
                "artifact_hints": [h.model_dump() for h in ec.artifact_hints],
            })

        dependencies = []
        for cd in card_data_list:
            for dep_title in cd["blocked_by_titles"]:
                dep_id = title_to_id.get(dep_title.lower().strip())
                if dep_id and dep_id != cd["id"]:
                    dependencies.append((cd["id"], dep_id))

        estimates = {cd["id"]: cd["estimate_hours"] for cd in card_data_list}
        scheduler_agent = SchedulerAgent()
        sched_result = await scheduler_agent.run(
            card_ids=[cd["id"] for cd in card_data_list],
            estimates=estimates,
            dependencies=dependencies,
            plan_start=date.today(),
            is_work=classification.is_work,
        )

        # Stream dependencies
        yield _sse({"type": "status", "message": "Mapping dependencies..."})
        for card_id, dep_id in dependencies:
            yield _sse({"type": "dependency", "data": {"from_id": dep_id, "to_id": card_id}})

        # Apply schedule
        for cd in card_data_list:
            sched = sched_result["schedule"].get(cd["id"], {})
            cd["start_day"] = sched.get("start_day")
            cd["end_day"] = sched.get("end_day")
            cd["due_date"] = sched.get("due_date")

        cp_set = set(sched_result["critical_path"])
        for cd in card_data_list:
            if cd["id"] in cp_set and "critical-path" not in cd["tags"]:
                cd["tags"].append("critical-path")

        # ── Step 5: Validate ──
        yield _sse({"type": "status", "message": "Validating plan quality..."})
        validator_agent = ValidatorAgent()
        validation = await validator_agent.run(
            cards=card_data_list,
            phases=[p.model_dump() for p in skeleton.phases],
            classification=classification,
            dag_issues=sched_result.get("dag_issues", []),
        )

        # ── Step 6: Write to DB ──
        yield _sse({"type": "status", "message": "Saving plan..."})
        plan = await engine._write_plan_to_db(
            db=workspace.db,
            workspace_id=workspace.workspace_id,
            user_id=workspace.user_id,
            prompt=prompt,
            classification=classification,
            phases=skeleton.phases,
            card_data_list=card_data_list,
            dependencies=dependencies,
            sched_result=sched_result,
            validation=validation,
            budget=budget,
            currency=currency,
        )

        # ── Complete ──
        total_hours = sum(cd.get("estimate_hours", 0) for cd in card_data_list)
        phase_names = [p.name for p in skeleton.phases]

        yield _sse({
            "type": "complete",
            "data": {
                "plan_id": str(plan.id),
                "title": plan.name,
                "description": plan.description,
                "total_cards": len(card_data_list),
                "total_hours": round(total_hours, 1),
                "duration_days": sched_result.get("duration_days", 0),
                "start_date": sched_result.get("start_date"),
                "end_date": sched_result.get("end_date"),
                "score": validation.score,
                "groups": phase_names,
                "warnings": validation.warnings,
                "risks": validation.risks,
            },
        })

    except Exception as e:
        logger.error(f"[SSE] Generation failed: {e}", exc_info=True)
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

    diff = await engine.update_plan(
        db=workspace.db,
        plan_id=plan_id,
        instruction=data.instruction,
    )
    return UpdateResult(**diff)


# =============================================================================
# ARTIFACT GENERATION
# =============================================================================

@router.post("/ai/cards/{card_id}/artifact", status_code=201)
async def generate_artifact(
    card_id: UUID,
    data: GenerateArtifactRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Generate an AI artifact for a card."""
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

    artifact = await engine.generate_artifact(
        db=workspace.db,
        card_id=card_id,
        user_id=workspace.user_id,
        artifact_type=data.artifact_type,
        artifact_title=data.title,
    )

    return {
        "id": str(artifact.id),
        "title": artifact.title,
        "artifact_type": artifact.artifact_type.value,
        "content": artifact.content,
        "type_label": artifact.type_label,
        "type_color": artifact.type_color,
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

    # Verify thread belongs to workspace
    from app.models.plan import Plan as PlanModel
    result = await workspace.db.execute(
        select(Thread)
        .join(Card, Thread.card_id == Card.id)
        .join(PlanModel, Card.plan_id == PlanModel.id)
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

    return {
        "id": str(assistant_msg.id),
        "role": "assistant",
        "content": assistant_msg.content,
        "model": assistant_msg.model,
        "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
    }


# =============================================================================
# HELPERS
# =============================================================================

def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
