"""Card schemas."""
from datetime import date
from typing import Optional, List
from decimal import Decimal
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import CardStatus, CardPriority, ActivityType


class CardCreate(BaseSchema):
    """Schema for creating a card."""

    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None
    status: CardStatus = CardStatus.TODO
    priority: CardPriority = CardPriority.MEDIUM
    phase_id: Optional[UUID] = None
    order: int = 0
    start_day: Optional[int] = None
    end_day: Optional[int] = None
    due_date: Optional[date] = None
    budget: Optional[Decimal] = None
    tags: Optional[List[str]] = None
    assigned_to_id: Optional[UUID] = None
    parent_card_id: Optional[UUID] = None
    dependency_ids: Optional[List[UUID]] = None


class CardUpdate(BaseSchema):
    """Schema for updating a card."""

    title: Optional[str] = Field(None, min_length=1, max_length=500)
    description: Optional[str] = None
    status: Optional[CardStatus] = None
    priority: Optional[CardPriority] = None
    phase_id: Optional[UUID] = None
    order: Optional[int] = None
    start_day: Optional[int] = None
    end_day: Optional[int] = None
    due_date: Optional[date] = None
    budget: Optional[Decimal] = None
    actual_cost: Optional[Decimal] = None
    tags: Optional[List[str]] = None
    assigned_to_id: Optional[UUID] = None
    settings: Optional[dict] = None
    slate: Optional[str] = None
    is_done: Optional[bool] = None


class CardResponse(BaseResponseSchema):
    """Card response schema."""

    title: str
    description: Optional[str]
    status: CardStatus
    priority: CardPriority
    phase_id: Optional[UUID]
    order: int
    start_day: Optional[int]
    end_day: Optional[int]
    due_date: Optional[date]
    budget: Optional[Decimal]
    actual_cost: Optional[Decimal]
    slate: Optional[str]
    ai_generated: bool
    ai_suggestions: dict
    tags: List[str]
    is_done: bool
    plan_id: UUID
    assigned_to_id: Optional[UUID]
    parent_card_id: Optional[UUID]
    dependency_ids: List[UUID] = []


class CardListResponse(BaseResponseSchema):
    """Card list item response."""

    title: str
    status: CardStatus
    priority: CardPriority
    phase_id: Optional[UUID]
    order: int
    budget: Optional[Decimal]
    due_date: Optional[date]
    is_done: bool
    ai_suggestions: dict = {}
    assigned_to_id: Optional[UUID]
    dependency_count: int = 0
    attachment_count: int = 0


class CardActivityResponse(BaseResponseSchema):
    """Card activity response schema."""

    card_id: UUID
    user_id: Optional[UUID]
    activity_type: ActivityType
    description: Optional[str]
    old_value: Optional[dict]
    new_value: Optional[dict]
    metadata: dict


class CardDependencyUpdate(BaseSchema):
    """Schema for updating card dependencies."""

    add_dependency_ids: Optional[List[UUID]] = None
    remove_dependency_ids: Optional[List[UUID]] = None
