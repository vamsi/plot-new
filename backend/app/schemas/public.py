"""Public share schemas - restricted data exposure for public access."""
from typing import Any, Optional, List
from decimal import Decimal
from uuid import UUID
from datetime import date, datetime
from pydantic import Field
from app.schemas.base import BaseSchema
from app.schemas.phase import PhaseResponse
from app.schemas.property import PropertyDefinitionResponse
from app.models.enum import TaskStatus, TaskPriority, AttachmentType


class SharedPlanResponse(BaseSchema):
    """Public plan response with showcase data for beautiful shared pages."""

    id: UUID
    name: str
    slug: str
    description: Optional[str]
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    total_budget: Optional[Decimal]
    currency: str
    start_date: Optional[date]
    end_date: Optional[date]
    duration_days: Optional[int]
    phases: List[PhaseResponse]
    property_definitions: List[PropertyDefinitionResponse] = []
    is_public: bool
    total_tasks: int
    completed_tasks: int
    overview_html: Optional[str] = None
    overview_enabled: bool = False
    created_at: datetime
    updated_at: datetime

    # Showcase fields
    plan_score: Optional[int] = None
    intent: Optional[str] = None
    tags: List[str] = []
    risks: List[dict] = []
    ai_insights: Optional[dict] = None
    goal: Optional[str] = None
    created_by_name: Optional[str] = None


class SharedTaskResponse(BaseSchema):
    """Public task response - excludes ai_suggestions and internal IDs."""

    id: UUID
    title: str
    description: Optional[str]
    status: TaskStatus
    priority: TaskPriority
    phase_id: Optional[UUID]
    order: int
    start_day: Optional[int]
    end_day: Optional[int]
    due_date: Optional[date]
    budget: Optional[Decimal]
    tags: List[str]
    plan_id: UUID
    parent_task_id: Optional[UUID]
    created_at: datetime
    updated_at: datetime


class SharedAttachmentResponse(BaseSchema):
    """Public attachment response - excludes created_by_id and message references."""

    id: UUID
    title: str
    description: Optional[str]
    attachment_type: AttachmentType
    content: dict
    preview_content: Optional[dict]
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    task_id: UUID
    created_at: datetime
    updated_at: datetime


class SharedPhaseStats(BaseSchema):
    """Computed per-phase statistics for showcase display."""

    phase_id: UUID
    total_tasks: int
    completed_tasks: int
    total_budget: Optional[Decimal] = None


class SharedPlanWithTasksResponse(BaseSchema):
    """Public plan response including tasks, views, and phase stats."""

    plan: SharedPlanResponse
    tasks: List[SharedTaskResponse]
    views: List[Any] = []  # Actual view objects (id, name, layout, config)
    phase_stats: List[SharedPhaseStats] = []


class PlanShareResponse(BaseSchema):
    """Response schema for plan share management."""

    id: UUID
    token: str
    is_active: bool
    is_listed: bool = False
    allowed_views: List[str] = []  # View IDs; empty = all views
    view_count: int
    created_at: datetime
    updated_at: datetime


class PlanShareCreate(BaseSchema):
    """Schema for creating a plan share."""

    allowed_views: Optional[List[str]] = None


class PlanShareUpdate(BaseSchema):
    """Schema for updating a plan share (e.g. changing allowed views)."""

    allowed_views: Optional[List[str]] = None
    is_listed: Optional[bool] = None


class ExplorePlanResponse(BaseSchema):
    """Lightweight plan data for the public explore gallery."""

    id: UUID
    name: str
    description: Optional[str]
    intent: Optional[str]
    plan_score: Optional[int]
    total_tasks: int
    completed_tasks: int
    duration_days: Optional[int]
    tags: List[str] = []
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    created_by_name: Optional[str]
    share_token: str
    view_count: int
    created_at: datetime
