"""Plot schemas."""
from datetime import date
from typing import Optional, List
from decimal import Decimal
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.schemas.phase import PhaseResponse
from app.schemas.property import PropertyDefinitionResponse


class PhaseConfig(BaseSchema):
    """Lightweight phase input type for plot create/update."""

    name: str
    slug: str
    color: Optional[str] = None
    order: int = 0
    description: Optional[str] = None
    weeks_label: Optional[str] = None


class RiskItem(BaseSchema):
    """Risk item in a plot."""

    level: str  # high, medium, low
    text: str
    phase: Optional[str] = None


class PlotCreate(BaseSchema):
    """Schema for creating a plot."""

    name: str = Field(..., min_length=1, max_length=255)
    slug: Optional[str] = Field(None, min_length=1, max_length=100, pattern=r"^[a-z0-9-]+$")
    description: Optional[str] = None
    goal: Optional[str] = None  # AI generation prompt
    intent: Optional[str] = None
    total_budget: Optional[Decimal] = None
    currency: str = "USD"
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    phases: Optional[List[PhaseConfig]] = None
    is_public: bool = False
    is_template: bool = False
    tags: Optional[List[str]] = None
    icon: Optional[str] = None
    space_id: Optional[UUID] = None


class PlotGenerateRequest(BaseSchema):
    """Schema for AI plot generation."""

    goal: str = Field(..., min_length=10, max_length=2000)
    budget: Optional[Decimal] = None
    currency: str = "USD"
    duration_hint: Optional[str] = None  # e.g., "6 months", "1 year"


class PlotUpdate(BaseSchema):
    """Schema for updating a plot."""

    name: Optional[str] = Field(None, min_length=1, max_length=255)
    icon: Optional[str] = None
    description: Optional[str] = None
    intent: Optional[str] = None
    total_budget: Optional[Decimal] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    phases: Optional[List[PhaseConfig]] = None
    is_public: Optional[bool] = None
    tags: Optional[List[str]] = None
    risks: Optional[list] = None
    settings: Optional[dict] = None
    views: Optional[list] = None
    overview_blob: Optional[dict] = None
    overview_text: Optional[str] = None
    overview_html: Optional[str] = None


class PlotResponse(BaseResponseSchema):
    """Plot response schema."""

    name: str
    slug: str
    description: Optional[str]
    goal: Optional[str]
    intent: Optional[str]
    status: str
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    total_budget: Optional[Decimal]
    currency: str
    start_date: Optional[date]
    end_date: Optional[date]
    duration_days: Optional[int]
    plot_score: Optional[int]
    ai_insights: dict
    risks: List[RiskItem]
    phases: List[PhaseResponse]
    property_definitions: List[PropertyDefinitionResponse] = []
    is_public: bool
    is_template: bool
    is_favorite: bool
    tags: List[str]
    views: Optional[list] = None
    overview_blob: Optional[dict] = None
    overview_text: Optional[str] = None
    overview_html: Optional[str] = None
    settings: Optional[dict] = None
    lifecycle: str
    total_tasks: int
    completed_tasks: int
    workspace_id: Optional[UUID] = None
    forked_from_id: Optional[UUID]
    created_by_id: Optional[UUID] = None


class PlotListResponse(BaseResponseSchema):
    """Plot list item response."""

    name: str
    slug: str
    description: Optional[str]
    intent: Optional[str]
    status: str
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    total_budget: Optional[Decimal]
    plot_score: Optional[int]
    lifecycle: str
    is_public: bool
    is_favorite: bool
    total_tasks: int
    completed_tasks: int
    created_by_id: Optional[UUID] = None
    created_by_name: Optional[str] = None
    created_by_avatar_url: Optional[str] = None
    collaborator_role: Optional[str] = None
