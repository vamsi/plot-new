"""
Resource Dependencies
=====================
Dependency injection for plan-scoped resources.

These dependencies automatically validate that the authenticated user
has access to the resource (owner, collaborator, or space member).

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
from sqlalchemy import select, or_, and_
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.card import Card
from app.models.thread import Thread
from app.models.attachment import Attachment
from app.models.plan_collaborator import PlanCollaborator
from app.models.user import UserWorkspace
from app.models.enum import CollaboratorRole, WorkspaceRole


# =============================================================================
# PLAN ACCESS FILTERS
# =============================================================================

def _plan_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR collaborator OR space member."""
    return [or_(
        Plan.created_by_id == user_id,
        Plan.id.in_(
            select(PlanCollaborator.plan_id).where(
                PlanCollaborator.user_id == user_id
            )
        ),
        and_(
            Plan.workspace_id.isnot(None),
            Plan.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id
                )
            ),
        ),
    )]


def _plan_write_filter(user_id: UUID) -> list:
    """Same but requires owner, EDITOR collaborator, or space write role."""
    return [or_(
        Plan.created_by_id == user_id,
        Plan.id.in_(
            select(PlanCollaborator.plan_id).where(
                PlanCollaborator.user_id == user_id,
                PlanCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
        and_(
            Plan.workspace_id.isnot(None),
            Plan.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id,
                    UserWorkspace.role.notin_([WorkspaceRole.VIEWER]),
                )
            ),
        ),
    )]


# =============================================================================
# PLAN DEPENDENCIES
# =============================================================================

async def _get_plan(
    plan_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plan:
    """Validate user has access to plan."""
    result = await auth.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


async def _get_plan_write(
    plan_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plan:
    """Validate user has write access to plan."""
    result = await auth.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            *_plan_write_filter(auth.user_id),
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
    auth: AuthContext = Depends(require_auth),
) -> Phase:
    """Validate phase belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")
    return phase


async def _get_phase_write(
    phase_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Phase:
    """Validate phase belongs to writable plan."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            *_plan_write_filter(auth.user_id),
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
    auth: AuthContext = Depends(require_auth),
) -> Card:
    """Validate card belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Card)
        .join(Plan, Card.plan_id == Plan.id)
        .options(selectinload(Card.dependencies))
        .where(
            Card.id == card_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    card = result.scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


async def _get_card_write(
    card_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Card:
    """Validate card belongs to writable plan."""
    result = await auth.db.execute(
        select(Card)
        .join(Plan, Card.plan_id == Plan.id)
        .options(selectinload(Card.dependencies))
        .where(
            Card.id == card_id,
            *_plan_write_filter(auth.user_id),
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
    auth: AuthContext = Depends(require_auth),
) -> Thread:
    """Validate thread belongs to an accessible plan."""
    result = await auth.db.execute(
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
            *_plan_access_filter(auth.user_id),
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


async def _get_thread_write(
    thread_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Thread:
    """Validate thread belongs to writable plan."""
    result = await auth.db.execute(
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
            *_plan_write_filter(auth.user_id),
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
    auth: AuthContext = Depends(require_auth),
) -> Attachment:
    """Validate attachment belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Card, Attachment.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


async def _get_attachment_write(
    attachment_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Attachment:
    """Validate attachment belongs to writable plan."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Card, Attachment.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            *_plan_write_filter(auth.user_id),
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


AttachmentDep = Annotated[Attachment, Depends(_get_attachment)]
AttachmentWriteDep = Annotated[Attachment, Depends(_get_attachment_write)]


# =============================================================================
# PLAN COLLABORATOR DEPENDENCIES
# =============================================================================

async def _get_plan_collaborator(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlanCollaborator:
    """Validate collaborator belongs to an accessible plan."""
    result = await auth.db.execute(
        select(PlanCollaborator)
        .join(Plan, PlanCollaborator.plan_id == Plan.id)
        .where(
            PlanCollaborator.id == collaborator_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


async def _get_plan_collaborator_write(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlanCollaborator:
    """Validate collaborator belongs to writable plan."""
    result = await auth.db.execute(
        select(PlanCollaborator)
        .join(Plan, PlanCollaborator.plan_id == Plan.id)
        .where(
            PlanCollaborator.id == collaborator_id,
            *_plan_write_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


PlanCollaboratorDep = Annotated[PlanCollaborator, Depends(_get_plan_collaborator)]
PlanCollaboratorWriteDep = Annotated[PlanCollaborator, Depends(_get_plan_collaborator_write)]
