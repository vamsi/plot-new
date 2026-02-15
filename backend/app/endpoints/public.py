"""
Public Share Endpoints
======================
Public endpoints for viewing shared plans. No authentication required.
"""

from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.plan import Plan
from app.endpoints.phases import phase_to_response as _phase_response
from app.models.plan_share import PlanShare
from app.models.card import Card
from app.models.attachment import Attachment
from app.schemas.public import (
    SharedPlanResponse,
    SharedCardResponse,
    SharedAttachmentResponse,
    SharedPlanWithCardsResponse,
)

router = APIRouter()


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def _shared_plan_response(plan: Plan, include_overview: bool = True) -> SharedPlanResponse:
    """Convert Plan to public response - excludes sensitive fields."""
    settings = plan.settings or {}
    overview_enabled = bool(settings.get("overview_enabled"))

    return SharedPlanResponse(
        id=plan.id,
        name=plan.name,
        slug=plan.slug,
        description=plan.description,
        cover_image_url=plan.cover_image_url,
        total_budget=plan.total_budget,
        currency=plan.currency or "USD",
        start_date=plan.start_date,
        end_date=plan.end_date,
        duration_days=plan.duration_days,
        phases=[_phase_response(p) for p in (plan.phases or [])],
        is_public=plan.is_public or False,
        total_cards=plan.total_cards or 0,
        completed_cards=plan.completed_cards or 0,
        overview_content=plan.overview_content if overview_enabled and include_overview else None,
        overview_enabled=overview_enabled and include_overview,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _shared_card_response(card: Card) -> SharedCardResponse:
    """Convert Card to public response - excludes ai_suggestions."""
    return SharedCardResponse(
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
        tags=card.tags or [],
        plan_id=card.plan_id,
        parent_card_id=card.parent_card_id,
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


def _shared_attachment_response(attachment: Attachment) -> SharedAttachmentResponse:
    """Convert Attachment to public response - excludes created_by_id."""
    return SharedAttachmentResponse(
        id=attachment.id,
        title=attachment.title,
        description=attachment.description,
        attachment_type=attachment.attachment_type,
        content=attachment.content,
        preview_content=attachment.preview_content,
        type_label=attachment.type_label,
        type_color=attachment.type_color,
        icon=attachment.icon,
        card_id=attachment.card_id,
        created_at=attachment.created_at,
        updated_at=attachment.updated_at,
    )


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/share/{token}", response_model=SharedPlanWithCardsResponse)
async def get_shared_plan(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get a shared plan by token.

    This endpoint is public - no authentication required.
    Returns the plan with its cards (no threads or AI data).
    """
    # Find the share by token
    result = await db.execute(
        select(PlanShare)
        .where(PlanShare.token == token, PlanShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get the plan
    result = await db.execute(
        select(Plan).where(Plan.id == share.plan_id)
    )
    plan = result.scalar_one_or_none()

    if not plan or plan.status in ("generating", "failed"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get cards for the plan
    result = await db.execute(
        select(Card)
        .where(Card.plan_id == plan.id)
        .order_by(Card.phase_id, Card.order)
    )
    cards = result.scalars().all()

    # Increment view count
    await db.execute(
        update(PlanShare)
        .where(PlanShare.id == share.id)
        .values(view_count=PlanShare.view_count + 1)
    )
    await db.commit()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    # Resolve shared views: if allowed_views is empty, share all plan views
    all_views = plan.views or []
    allowed_ids = share.allowed_views or []
    if allowed_ids:
        shared_views = [v for v in all_views if v.get("id") in allowed_ids]
    else:
        shared_views = all_views

    # Overview is included when: allowed_views is empty (all) OR "__overview__" is in allowed_views
    include_overview = not allowed_ids or "__overview__" in allowed_ids

    return SharedPlanWithCardsResponse(
        plan=_shared_plan_response(plan, include_overview=include_overview),
        cards=[_shared_card_response(c) for c in cards],
        views=shared_views,
    )


@router.get("/share/{token}/attachments", response_model=List[SharedAttachmentResponse])
async def get_shared_attachments(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get all attachments for a shared plan.

    This endpoint is public - no authentication required.
    Returns attachments for all cards in the plan.
    """
    # Find the share by token
    result = await db.execute(
        select(PlanShare)
        .where(PlanShare.token == token, PlanShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get attachments for all cards in the plan
    result = await db.execute(
        select(Attachment)
        .join(Card, Attachment.card_id == Card.id)
        .where(Card.plan_id == share.plan_id)
        .order_by(Attachment.created_at)
    )
    attachments = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_attachment_response(a) for a in attachments]


@router.get("/share/{token}/cards/{card_id}/attachments", response_model=List[SharedAttachmentResponse])
async def get_shared_card_attachments(
    token: str,
    card_id: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get attachments for a specific card in a shared plan.

    This endpoint is public - no authentication required.
    """
    # Find the share by token
    result = await db.execute(
        select(PlanShare)
        .where(PlanShare.token == token, PlanShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Verify the card belongs to the shared plan
    result = await db.execute(
        select(Card)
        .where(Card.id == card_id, Card.plan_id == share.plan_id)
    )
    card = result.scalar_one_or_none()

    if not card:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Card not found"
        )

    # Get attachments for the card
    result = await db.execute(
        select(Attachment)
        .where(Attachment.card_id == card_id)
        .order_by(Attachment.created_at)
    )
    attachments = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_attachment_response(a) for a in attachments]
