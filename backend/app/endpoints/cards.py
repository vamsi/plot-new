"""
Card Endpoints
==============
All card operations. Workspace prefix added at registration.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.card import Card, CardActivity
from app.models.attachment import Attachment
from app.models.plan import Plan
from app.models.enum import CardStatus
from app.endpoints.dependencies import PlanDep, PlanWriteDep, CardDep, CardWriteDep
from app.schemas import (
    CardCreate,
    CardUpdate,
    CardResponse,
    CardListResponse,
    CardActivityResponse,
)

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def card_to_response(card: Card) -> CardResponse:
    return CardResponse(
        id=card.id,
        title=card.title,
        description=card.description,
        status=card.status,
        priority=card.priority,
        phase_id=card.phase_id,
        order=card.order,
        start_day=card.start_day,
        end_day=card.end_day,
        due_date=card.due_date,
        budget=card.budget,
        actual_cost=card.actual_cost,
        slate=card.slate,
        ai_generated=card.ai_generated or False,
        ai_suggestions=card.ai_suggestions or {},
        tags=card.tags or [],
        is_done=card.is_done or False,
        plan_id=card.plan_id,
        assigned_to_id=card.assigned_to_id,
        parent_card_id=card.parent_card_id,
        dependency_ids=[dep.id for dep in card.dependencies] if card.dependencies else [],
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


def card_to_list_response(card: Card, attachment_count: int = 0) -> CardListResponse:
    return CardListResponse(
        id=card.id,
        title=card.title,
        status=card.status,
        priority=card.priority,
        phase_id=card.phase_id,
        order=card.order,
        budget=card.budget,
        due_date=card.due_date,
        is_done=card.is_done or False,
        assigned_to_id=card.assigned_to_id,
        dependency_count=len(card.dependencies) if card.dependencies else 0,
        attachment_count=attachment_count,
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


# =============================================================================
# LIST / CREATE (under plan)
# =============================================================================

@router.get("/plans/{plan_id}/cards", response_model=List[CardListResponse])
async def list_cards(
    plan: PlanDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
    status_filter: Optional[CardStatus] = Query(None, alias="status"),
    phase_id: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """List all cards in a plan."""
    attachment_count_subq = (
        select(func.count(Attachment.id))
        .where(Attachment.card_id == Card.id)
        .correlate(Card)
        .scalar_subquery()
        .label("attachment_count")
    )

    query = (
        select(Card, attachment_count_subq)
        .options(selectinload(Card.dependencies))
        .where(Card.plan_id == plan.id)
    )
    if status_filter:
        query = query.where(Card.status == status_filter)
    if phase_id:
        query = query.where(Card.phase_id == phase_id)

    query = query.order_by(Card.phase_id, Card.order).offset(offset).limit(limit)
    result = await workspace.db.execute(query)
    rows = result.all()

    return [card_to_list_response(row[0], attachment_count=row[1]) for row in rows]


@router.post("/plans/{plan_id}/cards", response_model=CardResponse, status_code=201)
async def create_card(
    data: CardCreate,
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Create a new card in the plan."""
    card = Card(
        title=data.title,
        description=data.description,
        status=data.status or "todo",
        priority=data.priority or "medium",
        phase_id=data.phase_id,
        order=data.order or 0,
        start_day=data.start_day,
        end_day=data.end_day,
        due_date=data.due_date,
        budget=data.budget,
        tags=data.tags or [],
        plan_id=plan.id,
        assigned_to_id=data.assigned_to_id,
        parent_card_id=data.parent_card_id,
        created_by_id=workspace.user_id,
        ai_generated=False,
        is_done=False,
    )
    workspace.db.add(card)
    await workspace.db.flush()

    # Increment plan.total_cards
    plan.total_cards = (plan.total_cards or 0) + 1

    await workspace.db.commit()

    # Re-fetch with dependencies eagerly loaded (required by card_to_response)
    result = await workspace.db.execute(
        select(Card).options(selectinload(Card.dependencies)).where(Card.id == card.id)
    )
    card = result.scalar_one()

    return card_to_response(card)


# =============================================================================
# GET / UPDATE / DELETE (by card_id)
# =============================================================================

@router.get("/cards/{card_id}", response_model=CardResponse)
async def get_card(card: CardDep):  # Auto-validated
    """Get a card by ID."""
    return card_to_response(card)


@router.patch("/cards/{card_id}", response_model=CardResponse)
async def update_card(
    data: CardUpdate,
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Update a card."""
    was_done = card.is_done
    update_data = data.model_dump(exclude_unset=True)

    # Sync is_done <-> status
    if "is_done" in update_data:
        if update_data["is_done"]:
            update_data["status"] = CardStatus.DONE
        elif card.status == CardStatus.DONE:
            update_data["status"] = CardStatus.TODO
    elif "status" in update_data:
        update_data["is_done"] = (update_data["status"] == CardStatus.DONE)

    for field, value in update_data.items():
        setattr(card, field, value)

    # Update plan.completed_cards if is_done changed
    if was_done != card.is_done:
        plan = await workspace.db.get(Plan, card.plan_id)
        if plan:
            plan.completed_cards = max(0, (plan.completed_cards or 0) + (1 if card.is_done else -1))

    await workspace.db.commit()
    await workspace.db.refresh(card)
    return card_to_response(card)


@router.delete("/cards/{card_id}", status_code=204)
async def delete_card(
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Delete a card."""
    # Decrement plan counters
    plan = await workspace.db.get(Plan, card.plan_id)
    if plan:
        plan.total_cards = max(0, (plan.total_cards or 0) - 1)
        if card.is_done:
            plan.completed_cards = max(0, (plan.completed_cards or 0) - 1)

    await workspace.db.delete(card)
    await workspace.db.commit()


@router.get("/cards/{card_id}/activities", response_model=List[CardActivityResponse])
async def list_card_activities(
    card: CardDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """List activities for a card."""
    result = await workspace.db.execute(
        select(CardActivity)
        .where(CardActivity.card_id == card.id)
        .order_by(CardActivity.created_at.desc())
    )
    activities = result.scalars().all()

    return [
        CardActivityResponse(
            id=a.id,
            card_id=a.card_id,
            user_id=a.user_id,
            activity_type=a.activity_type,
            description=a.description,
            old_value=a.old_value,
            new_value=a.new_value,
            metadata=a.extra_data or {},
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in activities
    ]
