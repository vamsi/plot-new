"""
Card Endpoints
==============
All card operations. Workspace prefix added at registration.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.card import Card, CardActivity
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
        phase=card.phase,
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
        plan_id=card.plan_id,
        assigned_to_id=card.assigned_to_id,
        parent_card_id=card.parent_card_id,
        dependency_ids=[],
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


def card_to_list_response(card: Card) -> CardListResponse:
    return CardListResponse(
        id=card.id,
        title=card.title,
        status=card.status,
        priority=card.priority,
        phase=card.phase,
        order=card.order,
        budget=card.budget,
        due_date=card.due_date,
        assigned_to_id=card.assigned_to_id,
        dependency_count=0,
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
    phase: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """List all cards in a plan."""
    query = select(Card).where(Card.plan_id == plan.id)
    if status_filter:
        query = query.where(Card.status == status_filter)
    if phase:
        query = query.where(Card.phase == phase)

    query = query.order_by(Card.phase, Card.order).offset(offset).limit(limit)
    result = await workspace.db.execute(query)
    cards = result.scalars().all()

    return [card_to_list_response(c) for c in cards]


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
        phase=data.phase,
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
    )
    workspace.db.add(card)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(card)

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
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(card, field, value)

    await workspace.db.commit()
    await workspace.db.refresh(card)
    return card_to_response(card)


@router.delete("/cards/{card_id}", status_code=204)
async def delete_card(
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Delete a card."""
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
