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
from app.models.card import Card
from app.models.thread import Thread
from app.models.artifact import Artifact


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
    """Validate thread belongs to workspace (via card -> plan)."""
    result = await workspace.db.execute(
        select(Thread)
        .join(Card, Thread.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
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
    workspace.require_write()
    result = await workspace.db.execute(
        select(Thread)
        .join(Card, Thread.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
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
# ARTIFACT DEPENDENCIES
# =============================================================================

async def _get_artifact(
    artifact_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Artifact:
    """Validate artifact belongs to workspace (via card -> plan)."""
    result = await workspace.db.execute(
        select(Artifact)
        .join(Card, Artifact.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Artifact.id == artifact_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    artifact = result.scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=404, detail="Artifact not found")
    return artifact


async def _get_artifact_write(
    artifact_id: UUID = Path(...),
    workspace: WorkspaceContext = Depends(require_workspace),
) -> Artifact:
    """Validate artifact belongs to workspace + write permission."""
    workspace.require_write()
    result = await workspace.db.execute(
        select(Artifact)
        .join(Card, Artifact.card_id == Card.id)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Artifact.id == artifact_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    artifact = result.scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=404, detail="Artifact not found")
    return artifact


ArtifactDep = Annotated[Artifact, Depends(_get_artifact)]
ArtifactWriteDep = Annotated[Artifact, Depends(_get_artifact_write)]
