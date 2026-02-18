"""
Phase Endpoints
===============
All phase operations. Plan-first architecture — no workspace scope.
"""

from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.models.phase import Phase
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.endpoints.dependencies import PlanDep, PlanWriteDep, PhaseDep, PhaseWriteDep
from app.schemas.phase import PhaseCreate, PhaseUpdate, PhaseResponse, PhaseReorderItem

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTER
# =============================================================================

def phase_to_response(phase: Phase) -> PhaseResponse:
    return PhaseResponse(
        id=phase.id,
        name=phase.name,
        slug=phase.slug,
        description=phase.description,
        phase_type=phase.phase_type,
        order=phase.order,
        color=phase.color,
        icon=phase.icon,
        start_date=phase.start_date,
        end_date=phase.end_date,
        duration_days=phase.duration_days,
        weeks_label=phase.weeks_label,
        budget=phase.budget,
        currency=phase.currency,
        status=phase.status or "active",
        progress_pct=phase.progress_pct,
        location=phase.location,
        recurrence=phase.recurrence,
        time_of_day=phase.time_of_day,
        skill_level=phase.skill_level,
        learning_outcomes=phase.learning_outcomes,
        meta=phase.meta,
        plan_id=phase.plan_id,
        created_at=phase.created_at,
        updated_at=phase.updated_at,
    )


# =============================================================================
# LIST / CREATE (under plan)
# =============================================================================

@router.get("/plans/{plan_id}/phases", response_model=List[PhaseResponse])
async def list_phases(
    plan: PlanDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all phases for a plan, ordered by `order`."""
    result = await auth.db.execute(
        select(Phase)
        .where(Phase.plan_id == plan.id)
        .order_by(Phase.order)
    )
    phases = result.scalars().all()
    return [phase_to_response(p) for p in phases]


@router.post("/plans/{plan_id}/phases", response_model=PhaseResponse, status_code=201)
async def create_phase(
    data: PhaseCreate,
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new phase in the plan."""
    phase = Phase(
        name=data.name,
        slug=data.slug,
        description=data.description,
        phase_type=data.phase_type,
        order=data.order,
        color=data.color,
        icon=data.icon,
        start_date=data.start_date,
        end_date=data.end_date,
        duration_days=data.duration_days,
        weeks_label=data.weeks_label,
        budget=data.budget,
        currency=data.currency,
        location=data.location,
        recurrence=data.recurrence,
        time_of_day=data.time_of_day,
        skill_level=data.skill_level,
        learning_outcomes=data.learning_outcomes,
        meta=data.meta,
        plan_id=plan.id,
        created_by_id=auth.user_id,
    )
    auth.db.add(phase)
    await auth.db.flush()

    # Dual-write: also create SelectOption under Phase PropertyDefinition
    result = await auth.db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.plan_id == plan.id,
            PropertyDefinition.system_key == "phase",
        )
    )
    phase_prop = result.scalar_one_or_none()
    if phase_prop:
        opt = SelectOption(
            id=phase.id,  # Reuse phase UUID as option UUID
            property_id=phase_prop.id,
            value=phase.slug,
            label=phase.name,
            color=phase.color,
            icon=phase.icon,
            description=phase.description,
            order=phase.order or 0,
        )
        auth.db.add(opt)

    await auth.db.commit()
    return phase_to_response(phase)


# =============================================================================
# GET / UPDATE / DELETE (by phase_id)
# =============================================================================

@router.get("/phases/{phase_id}", response_model=PhaseResponse)
async def get_phase(phase: PhaseDep):
    """Get a phase by ID."""
    return phase_to_response(phase)


@router.patch("/phases/{phase_id}", response_model=PhaseResponse)
async def update_phase(
    data: PhaseUpdate,
    phase: PhaseWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a phase."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(phase, field, value)

    # Dual-write: sync SelectOption
    result = await auth.db.execute(
        select(SelectOption).where(SelectOption.id == phase.id)
    )
    opt = result.scalar_one_or_none()
    if opt:
        if "name" in update_data:
            opt.label = phase.name
        if "slug" in update_data:
            opt.value = phase.slug
        if "color" in update_data:
            opt.color = phase.color
        if "icon" in update_data:
            opt.icon = phase.icon
        if "description" in update_data:
            opt.description = phase.description
        if "order" in update_data:
            opt.order = phase.order or 0

    await auth.db.commit()
    return phase_to_response(phase)


@router.delete("/phases/{phase_id}", status_code=204)
async def delete_phase(
    phase: PhaseWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a phase. Cards in this phase become unphased (phase_id = NULL)."""
    # Dual-write: also delete corresponding SelectOption
    result = await auth.db.execute(
        select(SelectOption).where(SelectOption.id == phase.id)
    )
    opt = result.scalar_one_or_none()
    if opt:
        await auth.db.delete(opt)

    await auth.db.delete(phase)
    await auth.db.commit()


# =============================================================================
# BULK REORDER
# =============================================================================

@router.put("/plans/{plan_id}/phases/reorder", response_model=List[PhaseResponse])
async def reorder_phases(
    items: List[PhaseReorderItem],
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Bulk reorder phases within a plan."""
    result = await auth.db.execute(
        select(Phase).where(Phase.plan_id == plan.id)
    )
    phases_by_id = {p.id: p for p in result.scalars().all()}

    for item in items:
        phase = phases_by_id.get(item.id)
        if phase:
            phase.order = item.order

    await auth.db.commit()

    result = await auth.db.execute(
        select(Phase).where(Phase.plan_id == plan.id).order_by(Phase.order)
    )
    return [phase_to_response(p) for p in result.scalars().all()]
