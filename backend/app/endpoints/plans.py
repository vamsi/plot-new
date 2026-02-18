"""
Plan Endpoints
==============
All plan operations. Plan-first architecture — no workspace scope.
"""

import secrets
import uuid
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy import func, select, or_
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.plan_share import PlanShare
from app.models.plan_collaborator import PlanCollaborator
from app.models.task import Task
from app.endpoints.dependencies import PlanDep, PlanWriteDep, _plan_access_filter
from app.services.sample_tasks import generate_sample_tasks
from app.services.title_generator import generate_plan_title, generate_plan_description
from app.schemas import (
    PlanCreate,
    PlanUpdate,
    PlanResponse,
    PlanListResponse,
    PlanGenerateRequest,
)
from app.schemas.phase import PhaseResponse
from app.schemas.public import PlanShareCreate, PlanShareResponse, PlanShareUpdate
from app.endpoints.phases import phase_to_response

router = APIRouter()


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/plans")
async def list_plans(
    auth: AuthContext = Depends(require_auth),
    search: Optional[str] = Query(None),
    is_template: Optional[bool] = Query(None),
    is_favorite: Optional[bool] = Query(None),
    lifecycle: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List all plans the user has access to (owned + collaborated + space).
    """
    base_filters = [
        Plan.status != "generating",
        *_plan_access_filter(auth.user_id),
    ]

    if lifecycle:
        base_filters.append(Plan.lifecycle == lifecycle)

    if search:
        base_filters.append(
            or_(
                Plan.name.ilike(f"%{search}%"),
                Plan.description.ilike(f"%{search}%"),
            )
        )

    if is_template is not None:
        base_filters.append(Plan.is_template == is_template)

    if is_favorite is not None:
        base_filters.append(Plan.is_favorite == is_favorite)

    # Get total count
    count_result = await auth.db.execute(
        select(func.count(Plan.id)).where(*base_filters)
    )
    total = count_result.scalar_one()

    # Get paginated results
    query = (
        select(Plan)
        .where(*base_filters)
        .order_by(Plan.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    result = await auth.db.execute(query)
    plans = result.scalars().all()

    return {
        "items": [_plan_list_response(p) for p in plans],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/plans/shared")
async def list_shared_plans(
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List plans shared with the current user (where they're a collaborator, not the creator).
    """
    base_filters = [
        PlanCollaborator.user_id == auth.user_id,
        Plan.status != "generating",
    ]

    # Get total count
    count_result = await auth.db.execute(
        select(func.count(Plan.id))
        .join(PlanCollaborator, PlanCollaborator.plan_id == Plan.id)
        .where(*base_filters)
    )
    total = count_result.scalar_one()

    # Get paginated results with creator eager-loaded
    query = (
        select(Plan, PlanCollaborator.role)
        .join(PlanCollaborator, PlanCollaborator.plan_id == Plan.id)
        .options(selectinload(Plan.created_by))
        .where(*base_filters)
        .order_by(Plan.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    result = await auth.db.execute(query)
    rows = result.all()

    items = []
    for plan, collab_role in rows:
        resp = _plan_list_response(plan)
        if plan.created_by:
            resp.created_by_name = plan.created_by.full_name or plan.created_by.username or plan.created_by.email
            resp.created_by_avatar_url = plan.created_by.avatar_url
        resp.collaborator_role = collab_role
        items.append(resp)

    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.post("/plans", response_model=PlanResponse, status_code=201)
async def create_plan(
    data: PlanCreate,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new plan."""
    plan = Plan(
        name=data.name,
        slug=str(uuid.uuid4()),
        description=data.description,
        goal=data.goal,
        intent=data.intent,
        total_budget=data.total_budget,
        currency=data.currency or "USD",
        start_date=data.start_date,
        end_date=data.end_date,
        is_public=data.is_public or False,
        is_template=data.is_template or False,
        workspace_id=data.space_id,
        created_by_id=auth.user_id,
    )
    auth.db.add(plan)
    await auth.db.flush()
    await auth.db.commit()
    return _plan_response(plan)


@router.post("/plans/generate", response_model=PlanResponse, status_code=201)
async def generate_plan(
    data: PlanGenerateRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Generate a plan from a goal description with auto-generated tasks."""
    # Generate creative title and description from the goal
    name = generate_plan_title(data.goal)
    description = generate_plan_description(data.goal)

    plan = Plan(
        name=name,
        slug=str(uuid.uuid4()),
        description=description,
        goal=data.goal,
        total_budget=data.budget,
        currency=data.currency or "USD",
        is_public=False,
        is_template=False,
        workspace_id=None,
        created_by_id=auth.user_id,
    )
    auth.db.add(plan)
    await auth.db.flush()

    # Create phase rows
    phase_defs = [
        ("Planning", "planning", "#3B82F6", 0),
        ("Preparation", "preparation", "#8B5CF6", 1),
        ("Execution", "execution", "#EC4899", 2),
        ("Review", "review", "#14B8A6", 3),
    ]
    phases_to_add = []
    for pname, pslug, pcolor, porder in phase_defs:
        phase = Phase(
            name=pname, slug=pslug, color=pcolor, order=porder,
            plan_id=plan.id, created_by_id=auth.user_id,
        )
        auth.db.add(phase)
        phases_to_add.append(phase)

    await auth.db.flush()
    slug_to_phase_id = {p.slug: p.id for p in phases_to_add}

    # Generate sample tasks based on the goal
    sample_tasks = generate_sample_tasks(data.goal, plan.id, auth.user_id, slug_to_phase_id)
    for task_data in sample_tasks:
        task = Task(**task_data)
        auth.db.add(task)

    # Update plan task counts
    plan.total_tasks = len(sample_tasks)
    plan.completed_tasks = 0

    await auth.db.commit()
    await auth.db.refresh(plan)
    return _plan_response(plan)


@router.get("/plans/{plan_id}", response_model=PlanResponse)
async def get_plan(plan: PlanDep):
    """Get a plan by ID."""
    return _plan_response(plan)


@router.get("/plans/{plan_id}/status")
async def get_plan_status(plan: PlanDep):
    """Lightweight status check for a plan (used during generation polling)."""
    return {"id": str(plan.id), "status": plan.status or "active", "name": plan.name}


@router.patch("/plans/{plan_id}", response_model=PlanResponse)
async def update_plan(
    data: PlanUpdate,
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a plan."""
    update_data = data.model_dump(exclude_unset=True)

    # Handle phases separately — sync Phase rows
    if "phases" in update_data:
        phases_input = update_data.pop("phases")
        if phases_input is not None:
            from sqlalchemy import select as sa_select
            result = await auth.db.execute(
                sa_select(Phase).where(Phase.plan_id == plan.id)
            )
            existing_phases = {p.slug: p for p in result.scalars().all()}

            incoming_slugs = set()
            for i, pc in enumerate(phases_input):
                slug = pc["slug"]
                incoming_slugs.add(slug)
                if slug in existing_phases:
                    p = existing_phases[slug]
                    p.name = pc.get("name", p.name)
                    p.color = pc.get("color", p.color)
                    p.order = i
                    p.description = pc.get("description", p.description)
                    p.weeks_label = pc.get("weeks_label", p.weeks_label)
                else:
                    new_phase = Phase(
                        name=pc["name"], slug=slug, color=pc.get("color"),
                        order=i, description=pc.get("description"),
                        weeks_label=pc.get("weeks_label"),
                        plan_id=plan.id, created_by_id=auth.user_id,
                    )
                    auth.db.add(new_phase)

            for slug, p in existing_phases.items():
                if slug not in incoming_slugs:
                    await auth.db.delete(p)

    for field, value in update_data.items():
        setattr(plan, field, value)

    await auth.db.commit()
    await auth.db.refresh(plan)
    return _plan_response(plan)


@router.delete("/plans/{plan_id}", status_code=204)
async def delete_plan(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a plan."""
    await auth.db.delete(plan)
    await auth.db.commit()


@router.post("/plans/{plan_id}/duplicate", response_model=PlanResponse, status_code=201)
async def duplicate_plan(
    original: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
    new_name: Optional[str] = Query(None),
):
    """Duplicate a plan including phases and tasks."""
    name = new_name or f"{original.name} (Copy)"

    duplicate = Plan(
        name=name,
        slug=str(uuid.uuid4()),
        description=original.description,
        goal=original.goal,
        intent=original.intent,
        total_budget=original.total_budget,
        currency=original.currency,
        start_date=original.start_date,
        end_date=original.end_date,
        duration_days=original.duration_days,
        is_public=False,
        is_template=False,
        workspace_id=None,
        created_by_id=auth.user_id,
        forked_from_id=original.id,
        plan_score=original.plan_score,
        tags=original.tags,
        risks=original.risks,
        ai_insights=original.ai_insights,
        views=original.views,
        settings=original.settings,
        total_tasks=original.total_tasks or 0,
        completed_tasks=0,
    )
    auth.db.add(duplicate)
    await auth.db.flush()

    # Duplicate Phase rows, mapping old_id → new_id
    phase_id_map: dict = {}
    for orig_phase in original.phases:
        new_phase = Phase(
            name=orig_phase.name,
            slug=orig_phase.slug,
            color=orig_phase.color,
            order=orig_phase.order,
            description=orig_phase.description,
            phase_type=orig_phase.phase_type,
            weeks_label=orig_phase.weeks_label,
            icon=orig_phase.icon,
            plan_id=duplicate.id,
            created_by_id=auth.user_id,
        )
        auth.db.add(new_phase)
        await auth.db.flush()
        phase_id_map[orig_phase.id] = new_phase.id

    # Duplicate Task rows with status reset
    result = await auth.db.execute(
        select(Task)
        .where(Task.plan_id == original.id)
        .order_by(Task.phase_id, Task.order)
    )
    orig_tasks = result.scalars().all()

    for task in orig_tasks:
        new_phase_id = phase_id_map.get(task.phase_id) if task.phase_id else None
        new_task = Task(
            title=task.title,
            description=task.description,
            status="todo",
            priority=task.priority,
            phase_id=new_phase_id,
            order=task.order,
            start_day=task.start_day,
            end_day=task.end_day,
            due_date=task.due_date,
            budget=task.budget,
            tags=task.tags,
            ai_suggestions=task.ai_suggestions,
            plan_id=duplicate.id,
            created_by_id=auth.user_id,
        )
        auth.db.add(new_task)

    await auth.db.commit()
    await auth.db.refresh(duplicate)
    return _plan_response(duplicate)


# =============================================================================
# LIFECYCLE ENDPOINTS
# =============================================================================

@router.post("/plans/{plan_id}/complete", response_model=PlanResponse)
async def complete_plan(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Mark a plan as completed."""
    plan.lifecycle = "completed"
    await auth.db.commit()
    return _plan_response(plan)


@router.post("/plans/{plan_id}/archive", response_model=PlanResponse)
async def archive_plan(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Archive a plan."""
    plan.lifecycle = "archived"
    await auth.db.commit()
    return _plan_response(plan)


@router.post("/plans/{plan_id}/activate", response_model=PlanResponse)
async def activate_plan(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Reactivate a plan (move back to active)."""
    plan.lifecycle = "active"
    await auth.db.commit()
    return _plan_response(plan)


# =============================================================================
# FAVORITE ENDPOINT
# =============================================================================

@router.post("/plans/{plan_id}/favorite", response_model=PlanResponse)
async def toggle_favorite(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Toggle the is_favorite flag on a plan."""
    plan.is_favorite = not plan.is_favorite
    await auth.db.commit()
    return _plan_response(plan)


# =============================================================================
# VIEWS ENDPOINT
# =============================================================================

@router.put("/plans/{plan_id}/views")
async def update_plan_views(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
    views: list = Body(...),
):
    """Update view configurations for a plan."""
    plan.views = views
    await auth.db.commit()
    return {"views": plan.views}


# =============================================================================
# SHARE MANAGEMENT ENDPOINTS
# =============================================================================

@router.post("/plans/{plan_id}/share", response_model=PlanShareResponse, status_code=201)
async def create_share(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
    data: Optional[PlanShareCreate] = None,
):
    """Create a public share link for a plan."""
    result = await auth.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    existing_share = result.scalar_one_or_none()

    if existing_share:
        return _share_response(existing_share)

    allowed_views = (data.allowed_views if data and data.allowed_views else None) or []

    share = PlanShare(
        token=secrets.token_urlsafe(16),
        plan_id=plan.id,
        is_active=True,
        allowed_views=allowed_views,
        view_count=0,
        created_by_id=auth.user_id,
    )
    auth.db.add(share)
    await auth.db.commit()
    await auth.db.refresh(share)

    return _share_response(share)


@router.get("/plans/{plan_id}/share", response_model=Optional[PlanShareResponse])
async def get_share(
    plan: PlanDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get the current share for a plan."""
    result = await auth.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        return None

    return _share_response(share)


@router.patch("/plans/{plan_id}/share", response_model=PlanShareResponse)
async def update_share(
    data: PlanShareUpdate,
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update the share settings for a plan (e.g. allowed views)."""
    result = await auth.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active share found for this plan",
        )

    if data.allowed_views is not None:
        share.allowed_views = data.allowed_views
    if data.is_listed is not None:
        share.is_listed = data.is_listed

    await auth.db.commit()
    await auth.db.refresh(share)
    return _share_response(share)


@router.delete("/plans/{plan_id}/share", status_code=204)
async def revoke_share(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Revoke the public share link for a plan."""
    result = await auth.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active share found for this plan",
        )

    share.is_active = False
    await auth.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def _plan_list_response(plan: Plan) -> PlanListResponse:
    return PlanListResponse(
        id=plan.id,
        name=plan.name,
        slug=plan.slug,
        description=plan.description,
        intent=plan.intent,
        status=plan.status or "active",
        cover_image_url=plan.cover_image_url,
        icon=plan.icon,
        total_budget=plan.total_budget,
        plan_score=plan.plan_score,
        lifecycle=plan.lifecycle or "active",
        is_public=plan.is_public,
        is_favorite=plan.is_favorite or False,
        total_tasks=plan.total_tasks or 0,
        completed_tasks=plan.completed_tasks or 0,
        created_by_id=plan.created_by_id,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _plan_response(plan: Plan) -> PlanResponse:
    return PlanResponse(
        id=plan.id,
        name=plan.name,
        slug=plan.slug,
        description=plan.description,
        goal=plan.goal,
        intent=plan.intent,
        status=plan.status or "active",
        cover_image_url=plan.cover_image_url,
        icon=plan.icon,
        total_budget=plan.total_budget,
        currency=plan.currency or "USD",
        start_date=plan.start_date,
        end_date=plan.end_date,
        duration_days=plan.duration_days,
        plan_score=plan.plan_score,
        ai_insights=plan.ai_insights or {},
        risks=[
            r if isinstance(r, dict) else {"level": "medium", "text": r}
            for r in (plan.risks or [])
        ],
        phases=[phase_to_response(p) for p in (plan.phases or [])],
        lifecycle=plan.lifecycle or "active",
        is_public=plan.is_public or False,
        is_template=plan.is_template or False,
        is_favorite=plan.is_favorite or False,
        tags=plan.tags or [],
        views=plan.views,
        overview_blob=plan.overview_blob,
        overview_text=plan.overview_text,
        overview_html=plan.overview_html,
        settings=plan.settings,
        total_tasks=plan.total_tasks or 0,
        completed_tasks=plan.completed_tasks or 0,
        workspace_id=plan.workspace_id,
        forked_from_id=plan.forked_from_id,
        created_by_id=plan.created_by_id,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _share_response(share: PlanShare) -> PlanShareResponse:
    return PlanShareResponse(
        id=share.id,
        token=share.token,
        is_active=share.is_active,
        is_listed=share.is_listed,
        allowed_views=share.allowed_views or [],
        view_count=share.view_count,
        created_at=share.created_at,
        updated_at=share.updated_at,
    )
