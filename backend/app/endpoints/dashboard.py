"""
Dashboard endpoint
==================
Returns "today's focus" data from the user's active plans.
"""

from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import _plan_access_filter
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.card import Card
from app.models.enum import CardStatus

router = APIRouter()

PRIORITY_ORDER: dict[str, int] = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _card_to_dashboard(card: Card, plan_name: str, phase_name: str | None) -> dict:
    return {
        "id": str(card.id),
        "title": card.title,
        "plan_id": str(card.plan_id),
        "plan_name": plan_name,
        "due_date": card.due_date.isoformat() if card.due_date else None,
        "status": card.status.value,
        "priority": card.priority.value,
        "phase_name": phase_name,
    }


@router.get("/dashboard")
async def get_dashboard(
    auth: AuthContext = Depends(require_auth),
):
    """Get dashboard data for the authenticated user."""
    db = auth.db
    today = date.today()
    week_from_now = today + timedelta(days=7)
    week_ago = today - timedelta(days=7)

    # Get all active plan IDs accessible to this user
    plan_query = (
        select(Plan.id, Plan.name)
        .where(
            Plan.lifecycle == "active",
            *_plan_access_filter(auth.user_id),
        )
    )
    plan_result = await db.execute(plan_query)
    plan_rows = plan_result.all()
    plan_ids = [r[0] for r in plan_rows]
    plan_names = {r[0]: r[1] for r in plan_rows}

    if not plan_ids:
        return {
            "overdue": [],
            "due_this_week": [],
            "in_progress": [],
            "suggested_next": [],
            "recently_completed": [],
            "stats": {
                "total_active_cards": 0,
                "completed_today": 0,
                "completed_this_week": 0,
            },
        }

    # Load all non-cancelled cards from active plans with their phases
    cards_query = (
        select(Card)
        .outerjoin(Phase, Card.phase_id == Phase.id)
        .where(
            Card.plan_id.in_(plan_ids),
            Card.status != CardStatus.CANCELLED,
        )
        .options()
    )
    cards_result = await db.execute(cards_query)
    all_cards = cards_result.scalars().all()

    # Load phase names
    phase_ids = {c.phase_id for c in all_cards if c.phase_id}
    phase_names: dict[UUID, str] = {}
    if phase_ids:
        phase_result = await db.execute(
            select(Phase.id, Phase.name).where(Phase.id.in_(phase_ids))
        )
        phase_names = {r[0]: r[1] for r in phase_result.all()}

    def to_dash(card: Card) -> dict:
        return _card_to_dashboard(
            card,
            plan_names.get(card.plan_id, ""),
            phase_names.get(card.phase_id),
        )

    # Categorize
    overdue: list[Card] = []
    due_this_week: list[Card] = []
    in_progress: list[Card] = []
    suggested_next: list[Card] = []
    recently_completed: list[Card] = []

    for card in all_cards:
        if card.is_done:
            if card.updated_at and card.updated_at.date() >= week_ago:
                recently_completed.append(card)
            continue

        if card.status == CardStatus.IN_PROGRESS:
            in_progress.append(card)

        if card.due_date:
            if card.due_date < today:
                overdue.append(card)
            elif card.due_date <= week_from_now:
                due_this_week.append(card)

        if card.status == CardStatus.TODO:
            suggested_next.append(card)

    # Sort
    overdue.sort(key=lambda c: c.due_date or today)
    due_this_week.sort(key=lambda c: c.due_date or today)
    in_progress.sort(key=lambda c: PRIORITY_ORDER.get(c.priority.value, 2))
    suggested_next.sort(key=lambda c: PRIORITY_ORDER.get(c.priority.value, 2))
    recently_completed.sort(
        key=lambda c: c.updated_at or c.created_at, reverse=True
    )

    # Stats
    total_active = sum(1 for c in all_cards if not c.is_done)
    completed_today = sum(
        1 for c in all_cards
        if c.is_done and c.updated_at and c.updated_at.date() == today
    )
    completed_this_week = len(recently_completed)

    return {
        "overdue": [to_dash(c) for c in overdue[:10]],
        "due_this_week": [to_dash(c) for c in due_this_week[:10]],
        "in_progress": [to_dash(c) for c in in_progress[:10]],
        "suggested_next": [to_dash(c) for c in suggested_next[:10]],
        "recently_completed": [to_dash(c) for c in recently_completed[:10]],
        "stats": {
            "total_active_cards": total_active,
            "completed_today": completed_today,
            "completed_this_week": completed_this_week,
        },
    }
