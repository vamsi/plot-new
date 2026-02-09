"""
Plan Endpoints
==============
All plan operations. Workspace prefix added at registration.
"""

import secrets
import uuid
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select, or_

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.plan import Plan
from app.models.plan_share import PlanShare
from app.models.card import Card
from app.endpoints.dependencies import PlanDep, PlanWriteDep
from app.services.sample_cards import generate_sample_cards
from app.services.title_generator import generate_plan_title, generate_plan_description
from app.schemas import (
    PlanCreate,
    PlanUpdate,
    PlanResponse,
    PlanListResponse,
    PlanGenerateRequest,
)
from app.schemas.public import PlanShareResponse

router = APIRouter()


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/plans")
async def list_plans(
    workspace: WorkspaceContext = Depends(require_workspace),
    search: Optional[str] = Query(None),
    is_template: Optional[bool] = Query(None),
    is_favorite: Optional[bool] = Query(None),
    lifecycle: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List all plans in the workspace.

    Plans are automatically scoped to the workspace in the URL.
    Returns items with total count for pagination.
    """
    base_filters = [
        Plan.workspace_id == workspace.workspace_id,
        Plan.status != "generating",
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
    count_result = await workspace.db.execute(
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
    result = await workspace.db.execute(query)
    plans = result.scalars().all()

    return {
        "items": [_plan_list_response(p) for p in plans],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.post("/plans", response_model=PlanResponse, status_code=201)
async def create_plan(
    data: PlanCreate,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Create a new plan in the workspace.

    Requires write access to the workspace.
    """
    workspace.require_write()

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
        workspace_id=workspace.workspace_id,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(plan)
    await workspace.db.flush()
    await workspace.db.commit()
    return _plan_response(plan)


@router.post("/plans/generate", response_model=PlanResponse, status_code=201)
async def generate_plan(
    data: PlanGenerateRequest,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Generate a plan from a goal description with auto-generated cards.

    Requires write access to the workspace.
    """
    workspace.require_write()

    # Generate creative title and description from the goal
    name = generate_plan_title(data.goal)
    description = generate_plan_description(data.goal)

    # Define phases for the plan
    phases = [
        {"name": "Planning", "slug": "planning", "color": "#3B82F6", "order": 0},
        {"name": "Preparation", "slug": "preparation", "color": "#8B5CF6", "order": 1},
        {"name": "Execution", "slug": "execution", "color": "#EC4899", "order": 2},
        {"name": "Review", "slug": "review", "color": "#14B8A6", "order": 3},
    ]

    plan = Plan(
        name=name,
        slug=str(uuid.uuid4()),
        description=description,
        goal=data.goal,
        total_budget=data.budget,
        currency=data.currency or "USD",
        is_public=False,
        is_template=False,
        phases=phases,
        workspace_id=workspace.workspace_id,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(plan)
    await workspace.db.flush()

    # Generate sample cards based on the goal
    sample_cards = generate_sample_cards(data.goal, plan.id, workspace.user_id)
    for card_data in sample_cards:
        card = Card(**card_data)
        workspace.db.add(card)

    # Update plan card counts
    plan.total_cards = len(sample_cards)
    plan.completed_cards = 0

    await workspace.db.commit()
    await workspace.db.refresh(plan)
    return _plan_response(plan)


@router.get("/plans/{plan_id}", response_model=PlanResponse)
async def get_plan(plan: PlanDep):  # Auto-validated
    """Get a plan by ID within the workspace."""
    return _plan_response(plan)


@router.get("/plans/{plan_id}/status")
async def get_plan_status(plan: PlanDep):
    """Lightweight status check for a plan (used during generation polling)."""
    return {"id": str(plan.id), "status": plan.status or "active", "name": plan.name}


@router.patch("/plans/{plan_id}", response_model=PlanResponse)
async def update_plan(
    data: PlanUpdate,
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Update a plan.

    Requires write access to the workspace.
    """
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if field == "phases" and value is not None:
            setattr(plan, field, [p.model_dump() for p in value])
        else:
            setattr(plan, field, value)

    await workspace.db.commit()
    return _plan_response(plan)


@router.delete("/plans/{plan_id}", status_code=204)
async def delete_plan(
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Delete a plan.

    Requires write access to the workspace.
    """
    await workspace.db.delete(plan)
    await workspace.db.commit()


@router.post("/plans/{plan_id}/duplicate", response_model=PlanResponse, status_code=201)
async def duplicate_plan(
    original: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
    new_name: Optional[str] = Query(None),
):
    """
    Duplicate a plan within the same workspace.

    Requires write access to the workspace.
    """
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
        is_public=False,
        is_template=False,
        phases=original.phases,
        workspace_id=workspace.workspace_id,
        created_by_id=workspace.user_id,
        forked_from_id=original.id,
    )
    workspace.db.add(duplicate)
    await workspace.db.flush()
    await workspace.db.commit()
    return _plan_response(duplicate)


# =============================================================================
# LIFECYCLE ENDPOINTS
# =============================================================================

@router.post("/plans/{plan_id}/complete", response_model=PlanResponse)
async def complete_plan(
    plan: PlanWriteDep,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Mark a plan as completed."""
    plan.lifecycle = "completed"
    await workspace.db.commit()
    return _plan_response(plan)


@router.post("/plans/{plan_id}/archive", response_model=PlanResponse)
async def archive_plan(
    plan: PlanWriteDep,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Archive a plan."""
    plan.lifecycle = "archived"
    await workspace.db.commit()
    return _plan_response(plan)


@router.post("/plans/{plan_id}/activate", response_model=PlanResponse)
async def activate_plan(
    plan: PlanWriteDep,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Reactivate a plan (move back to active)."""
    plan.lifecycle = "active"
    await workspace.db.commit()
    return _plan_response(plan)


# =============================================================================
# FAVORITE ENDPOINT
# =============================================================================

@router.post("/plans/{plan_id}/favorite", response_model=PlanResponse)
async def toggle_favorite(
    plan: PlanWriteDep,
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Toggle the is_favorite flag on a plan."""
    plan.is_favorite = not plan.is_favorite
    await workspace.db.commit()
    return _plan_response(plan)


# =============================================================================
# SHARE MANAGEMENT ENDPOINTS
# =============================================================================

@router.post("/plans/{plan_id}/share", response_model=PlanShareResponse, status_code=201)
async def create_share(
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Create a public share link for a plan.

    If a share already exists, returns the existing share.
    Requires write access to the workspace.
    """
    # Check if share already exists
    result = await workspace.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    existing_share = result.scalar_one_or_none()

    if existing_share:
        return _share_response(existing_share)

    # Create new share with 128-bit entropy token
    share = PlanShare(
        token=secrets.token_urlsafe(16),  # 22 chars, 128 bits
        plan_id=plan.id,
        is_active=True,
        view_count=0,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(share)
    await workspace.db.commit()
    await workspace.db.refresh(share)

    return _share_response(share)


@router.get("/plans/{plan_id}/share", response_model=Optional[PlanShareResponse])
async def get_share(
    plan: PlanDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Get the current share for a plan.

    Returns null if no active share exists.
    """
    result = await workspace.db.execute(
        select(PlanShare).where(
            PlanShare.plan_id == plan.id,
            PlanShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        return None

    return _share_response(share)


@router.delete("/plans/{plan_id}/share", status_code=204)
async def revoke_share(
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """
    Revoke the public share link for a plan.

    This deactivates the share - the token will no longer work.
    Requires write access to the workspace.
    """
    result = await workspace.db.execute(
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
    await workspace.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def _plan_list_response(plan: Plan) -> PlanListResponse:
    """Convert Plan to list response."""
    return PlanListResponse(
        id=plan.id,
        name=plan.name,
        slug=plan.slug,
        description=plan.description,
        intent=plan.intent,
        status=plan.status or "active",
        cover_image_url=plan.cover_image_url,
        total_budget=plan.total_budget,
        plan_score=plan.plan_score,
        lifecycle=plan.lifecycle or "active",
        is_public=plan.is_public,
        is_favorite=plan.is_favorite or False,
        total_cards=plan.total_cards or 0,
        completed_cards=plan.completed_cards or 0,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _plan_response(plan: Plan) -> PlanResponse:
    """Convert Plan to full response."""
    return PlanResponse(
        id=plan.id,
        name=plan.name,
        slug=plan.slug,
        description=plan.description,
        goal=plan.goal,
        intent=plan.intent,
        status=plan.status or "active",
        cover_image_url=plan.cover_image_url,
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
        phases=plan.phases or [],
        lifecycle=plan.lifecycle or "active",
        is_public=plan.is_public or False,
        is_template=plan.is_template or False,
        is_favorite=plan.is_favorite or False,
        tags=plan.tags or [],
        total_cards=plan.total_cards or 0,
        completed_cards=plan.completed_cards or 0,
        workspace_id=plan.workspace_id,
        forked_from_id=plan.forked_from_id,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _share_response(share: PlanShare) -> PlanShareResponse:
    """Convert PlanShare to response."""
    return PlanShareResponse(
        id=share.id,
        token=share.token,
        is_active=share.is_active,
        view_count=share.view_count,
        created_at=share.created_at,
        updated_at=share.updated_at,
    )
