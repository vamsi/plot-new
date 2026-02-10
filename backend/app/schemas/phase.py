"""Phase schemas."""
from datetime import date
from typing import Optional, List
from decimal import Decimal
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema


class PhaseCreate(BaseSchema):
    """Schema for creating a phase."""

    name: str = Field(..., min_length=1, max_length=150)
    slug: str = Field(..., min_length=1, max_length=80)
    description: Optional[str] = None
    phase_type: Optional[str] = None
    order: int = 0
    color: Optional[str] = None
    icon: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    duration_days: Optional[int] = None
    weeks_label: Optional[str] = None
    budget: Optional[Decimal] = None
    currency: Optional[str] = None
    location: Optional[str] = None
    recurrence: Optional[str] = None
    time_of_day: Optional[str] = None
    skill_level: Optional[str] = None
    learning_outcomes: Optional[List[str]] = None
    meta: Optional[dict] = None


class PhaseUpdate(BaseSchema):
    """Schema for updating a phase."""

    name: Optional[str] = Field(None, min_length=1, max_length=150)
    slug: Optional[str] = Field(None, min_length=1, max_length=80)
    description: Optional[str] = None
    phase_type: Optional[str] = None
    order: Optional[int] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    duration_days: Optional[int] = None
    weeks_label: Optional[str] = None
    budget: Optional[Decimal] = None
    currency: Optional[str] = None
    status: Optional[str] = None
    location: Optional[str] = None
    recurrence: Optional[str] = None
    time_of_day: Optional[str] = None
    skill_level: Optional[str] = None
    learning_outcomes: Optional[List[str]] = None
    meta: Optional[dict] = None


class PhaseResponse(BaseResponseSchema):
    """Phase response schema."""

    name: str
    slug: str
    description: Optional[str]
    phase_type: Optional[str]
    order: int
    color: Optional[str]
    icon: Optional[str]
    start_date: Optional[date]
    end_date: Optional[date]
    duration_days: Optional[int]
    weeks_label: Optional[str]
    budget: Optional[Decimal]
    currency: Optional[str]
    status: str
    progress_pct: Optional[float]
    location: Optional[str]
    recurrence: Optional[str]
    time_of_day: Optional[str]
    skill_level: Optional[str]
    learning_outcomes: Optional[List[str]]
    meta: Optional[dict]
    plan_id: UUID


class PhaseReorderItem(BaseSchema):
    """Item for bulk reorder."""

    id: UUID
    order: int
