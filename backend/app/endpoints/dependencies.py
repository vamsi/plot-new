"""
Resource Dependencies
=====================
Dependency injection for workspace-scoped resources.

These dependencies automatically validate that resources belong to the
workspace in the URL. Endpoints receive validated objects, not raw IDs.

Usage:
    @router.get("/cards/{card_id}")
    async def get_card(card: CardDep):
        return card  # Already validated

    @router.patch("/cards/{card_id}")
    async def update_card(card: CardWriteDep, data: CardUpdate):
        # card validated + write permission checked
        ...
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Path
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.card import Card
from app.models.thread import Thread
from app.models.attachment import Attachment


# =============================================================================
# PLAN DEPENDENCIES
# =============================================================================

async def _get_plan(
    plan_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Plan:
    """Validate plan belongs to workspace."""
    result = await workspace.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


async def _get_plan_write(
    plan_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Plan:
    """Validate plan belongs to workspace + write permission."""
    workspace.require_write()
    result = await workspace.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


PlanDep = Annotated[Plan, Depends(_get_plan)]
PlanWriteDep = Annotated[Plan, Depends(_get_plan_write)]


# =============================================================================
# PHASE DEPENDENCIES
# =============================================================================

async def _get_phase(
    phase_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Phase:
    """Validate phase belongs to workspace (via plan)."""
    result = await workspace.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")
    return phase


async def _get_phase_write(
    phase_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Phase:
    """Validate phase belongs to workspace + write permission."""
    workspace.require_write()
    result = await workspace.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")
    return phase


PhaseDep = Annotated[Phase, Depends(_get_phase)]
PhaseWriteDep = Annotated[Phase, Depends(_get_phase_write)]


# =============================================================================
# CARD DEPENDENCIES
# =============================================================================

async def _get_card(
    card_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Card:
    """Validate card belongs to workspace (via plan)."""
    result = await workspace.db.execute(
        select(Card)
        .join(Plan, Card.plan_id == Plan.id)
        .options(selectinload(Card.dependencies))
        .where(
            Card.id == card_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    card = result.scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


async def _get_card_write(
    card_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Card:
    """Validate card belongs to workspace + write permission."""
    workspace.require_write()
    result = await workspace.db.execute(
        select(Card)
        .join(Plan, Card.plan_id == Plan.id)
        .options(selectinload(Card.dependencies))
        .where(
            Card.id == card_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    card = result.scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


CardDep = Annotated[Card, Depends(_get_card)]
CardWriteDep = Annotated[Card, Depends(_get_card_write)]


# =============================================================================
# THREAD DEPENDENCIES
# =============================================================================

async def _get_thread(
    thread_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Thread:
    """Validate thread belongs to workspace (via card->plan or directly via plan)."""
    from sqlalchemy import or_
    from sqlalchemy.orm import outerjoin

    result = await workspace.db.execute(
        select(Thread)
        .outerjoin(Card, Thread.card_id == Card.id)
        .join(
            Plan,
            or_(
                Plan.id == Card.plan_id,
                Plan.id == Thread.plan_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


async def _get_thread_write(
    thread_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Thread:
    """Validate thread belongs to workspace + write permission."""
    from sqlalchemy import or_

    workspace.require_write()
    result = await workspace.db.execute(
        select(Thread)
        .outerjoin(Card, Thread.card_id == Card.id)
        .join(
            Plan,
            or_(
                Plan.id == Card.plan_id,
                Plan.id == Thread.plan_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


ThreadDep = Annotated[Thread, Depends(_get_thread)]
ThreadWriteDep = Annotated[Thread, Depends(_get_thread_write)]


# =============================================================================
# ATTACHMENT DEPENDENCIES
# =============================================================================

async def _get_attachment(
    attachment_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Attachment:
    """Validate attachment belongs to workspace (via card -> plan)."""
    result = await workspace.db.execute(
        select(Attachment)
        .join(Card, Attachment.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


async def _get_attachment_write(
    attachment_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Attachment:
    """Validate attachment belongs to workspace + write permission."""
    workspace.require_write()
    result = await workspace.db.execute(
        select(Attachment)
        .join(Card, Attachment.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


AttachmentDep = Annotated[Attachment, Depends(_get_attachment)]
AttachmentWriteDep = Annotated[Attachment, Depends(_get_attachment_write)]
