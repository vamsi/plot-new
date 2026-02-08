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
from app.models.plan_share import PlanShare
from app.models.card import Card
from app.models.artifact import Artifact
from app.schemas.public import (
    SharedPlanResponse,
    SharedCardResponse,
    SharedArtifactResponse,
    SharedPlanWithCardsResponse,
)

router = APIRouter()


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def _shared_plan_response(plan: Plan) -> SharedPlanResponse:
    """Convert Plan to public response - excludes sensitive fields."""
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
        phases=plan.phases or [],
        is_public=plan.is_public or False,
        total_cards=plan.total_cards or 0,
        completed_cards=plan.completed_cards or 0,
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
        phase=card.phase,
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


def _shared_artifact_response(artifact: Artifact) -> SharedArtifactResponse:
    """Convert Artifact to public response - excludes created_by_id."""
    return SharedArtifactResponse(
        id=artifact.id,
        title=artifact.title,
        description=artifact.description,
        artifact_type=artifact.artifact_type,
        content=artifact.content,
        preview_content=artifact.preview_content,
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        card_id=artifact.card_id,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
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
        .order_by(Card.phase, Card.order)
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

    return SharedPlanWithCardsResponse(
        plan=_shared_plan_response(plan),
        cards=[_shared_card_response(c) for c in cards],
    )


@router.get("/share/{token}/artifacts", response_model=List[SharedArtifactResponse])
async def get_shared_artifacts(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get all artifacts for a shared plan.

    This endpoint is public - no authentication required.
    Returns artifacts for all cards in the plan.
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

    # Get artifacts for all cards in the plan
    result = await db.execute(
        select(Artifact)
        .join(Card, Artifact.card_id == Card.id)
        .where(Card.plan_id == share.plan_id)
        .order_by(Artifact.created_at)
    )
    artifacts = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_artifact_response(a) for a in artifacts]


@router.get("/share/{token}/cards/{card_id}/artifacts", response_model=List[SharedArtifactResponse])
async def get_shared_card_artifacts(
    token: str,
    card_id: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get artifacts for a specific card in a shared plan.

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

    # Get artifacts for the card
    result = await db.execute(
        select(Artifact)
        .where(Artifact.card_id == card_id)
        .order_by(Artifact.created_at)
    )
    artifacts = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_artifact_response(a) for a in artifacts]
