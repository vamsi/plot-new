"""Phase schemas."""
from typing import Optional
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema


class PhaseCreate(BaseSchema):
    """Schema for creating a phase."""

    name: str = Field(..., min_length=1, max_length=150)
    slug: str = Field(..., min_length=1, max_length=80)
    description: Optional[str] = None
    order: int = 0
    color: Optional[str] = None
    icon: Optional[str] = None
    weeks_label: Optional[str] = None
    meta: Optional[dict] = None


class PhaseUpdate(BaseSchema):
    """Schema for updating a phase."""

    name: Optional[str] = Field(None, min_length=1, max_length=150)
    slug: Optional[str] = Field(None, min_length=1, max_length=80)
    description: Optional[str] = None
    order: Optional[int] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    weeks_label: Optional[str] = None
    status: Optional[str] = None
    meta: Optional[dict] = None


class PhaseResponse(BaseResponseSchema):
    """Phase response schema."""

    name: str
    slug: str
    description: Optional[str]
    order: int
    color: Optional[str]
    icon: Optional[str]
    weeks_label: Optional[str]
    status: str
    progress_pct: Optional[float]
    meta: Optional[dict]
    plot_id: UUID


class PhaseReorderItem(BaseSchema):
    """Item for bulk reorder."""

    id: UUID
    order: int
