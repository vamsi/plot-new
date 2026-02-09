"""Public share schemas - restricted data exposure for public access."""
from typing import Optional, List
from decimal import Decimal
from uuid import UUID
from datetime import date, datetime
from pydantic import Field
from app.schemas.base import BaseSchema
from app.schemas.plan import PhaseConfig
from app.models.enum import CardStatus, CardPriority, ArtifactType


class SharedPlanResponse(BaseSchema):
    """Public plan response - excludes sensitive fields like goal, ai_insights."""

    id: UUID
    name: str
    slug: str
    description: Optional[str]
    cover_image_url: Optional[str]
    total_budget: Optional[Decimal]
    currency: str
    start_date: Optional[date]
    end_date: Optional[date]
    duration_days: Optional[int]
    phases: List[PhaseConfig]
    is_public: bool
    total_cards: int
    completed_cards: int
    created_at: datetime
    updated_at: datetime


class SharedCardResponse(BaseSchema):
    """Public card response - excludes ai_suggestions and internal IDs."""

    id: UUID
    title: str
    description: Optional[str]
    status: CardStatus
    priority: CardPriority
    phase: Optional[str]
    order: int
    start_day: Optional[int]
    end_day: Optional[int]
    due_date: Optional[date]
    budget: Optional[Decimal]
    tags: List[str]
    plan_id: UUID
    parent_card_id: Optional[UUID]
    created_at: datetime
    updated_at: datetime


class SharedArtifactResponse(BaseSchema):
    """Public artifact response - excludes created_by_id and message references."""

    id: UUID
    title: str
    description: Optional[str]
    artifact_type: ArtifactType
    content: dict
    preview_content: Optional[dict]
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    card_id: UUID
    created_at: datetime
    updated_at: datetime


class SharedPlanWithCardsResponse(BaseSchema):
    """Public plan response including cards."""

    plan: SharedPlanResponse
    cards: List[SharedCardResponse]


class PlanShareResponse(BaseSchema):
    """Response schema for plan share management."""

    id: UUID
    token: str
    is_active: bool
    view_count: int
    created_at: datetime
    updated_at: datetime


class PlanShareCreate(BaseSchema):
    """Schema for creating a plan share."""

    pass  # No fields needed - token is auto-generated
