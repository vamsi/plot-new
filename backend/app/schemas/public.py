"""Public share schemas - restricted data exposure for public access."""
from typing import Any, Optional, List
from uuid import UUID
from datetime import date, datetime
from pydantic import Field
from app.schemas.base import BaseSchema
from app.schemas.property import PropertyDefinitionResponse
from app.schemas.task import DependencyInfo
from app.models.enum import ArtifactType


class SharedPlotResponse(BaseSchema):
    """Public plot response with showcase data for beautiful shared pages."""

    id: UUID
    name: str
    slug: str
    description: Optional[str]
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    start_date: Optional[date]
    end_date: Optional[date]
    duration_days: Optional[int]
    primary_property_id: Optional[UUID] = None
    property_definitions: List[PropertyDefinitionResponse] = []
    is_public: bool
    total_tasks: int
    completed_tasks: int
    overview_html: Optional[str] = None
    overview_enabled: bool = False
    created_at: datetime
    updated_at: datetime

    # Showcase fields
    plot_score: Optional[int] = None
    intent: Optional[str] = None
    tags: List[str] = []
    risks: List[dict] = []
    ai_insights: Optional[dict] = None
    goal: Optional[str] = None
    created_by_name: Optional[str] = None
    executive_summary: Optional[str] = None


class SharedTaskResponse(BaseSchema):
    """Public task response - excludes ai_suggestions and internal IDs."""

    id: UUID
    title: str
    description: Optional[str]
    status: str
    priority: Optional[str] = None
    order: int
    start_date: Optional[date]
    due_date: Optional[date]
    plot_id: UUID
    parent_task_id: Optional[UUID]
    last_ai_message: Optional[str] = None
    properties: dict[str, Any] = Field(default_factory=dict)
    blocked_by: List[DependencyInfo] = Field(default_factory=list)
    blocking: List[DependencyInfo] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class SharedArtifactResponse(BaseSchema):
    """Public artifact response - excludes created_by_id and message references."""

    id: UUID
    title: str
    description: Optional[str]
    artifact_type: ArtifactType
    artifact_type_key: str
    content: dict
    preview_content: Optional[dict]
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    task_id: UUID
    created_at: datetime
    updated_at: datetime


class SharedGroupStats(BaseSchema):
    """Computed per-group statistics for showcase display."""

    group_id: UUID
    total_tasks: int
    completed_tasks: int


class SharedPlotWithTasksResponse(BaseSchema):
    """Public plot response including tasks, views, and group stats."""

    plot: SharedPlotResponse
    tasks: List[SharedTaskResponse]
    views: List[Any] = []  # Actual view objects (id, name, layout, config)
    group_stats: List[SharedGroupStats] = []


class PlotShareResponse(BaseSchema):
    """Response schema for plot share management."""

    id: UUID
    token: str
    is_active: bool
    is_listed: bool = False
    allowed_views: List[str] = []  # View IDs; empty = all views
    view_count: int
    fork_count: int = 0
    created_at: datetime
    updated_at: datetime


class PlotShareCreate(BaseSchema):
    """Schema for creating a plot share."""

    allowed_views: Optional[List[str]] = None


class PlotShareUpdate(BaseSchema):
    """Schema for updating a plot share (e.g. changing allowed views)."""

    allowed_views: Optional[List[str]] = None
    is_listed: Optional[bool] = None


class ExplorePlotResponse(BaseSchema):
    """Lightweight plot data for the public explore gallery."""

    id: UUID
    name: str
    description: Optional[str]
    intent: Optional[str]
    plot_score: Optional[int]
    total_tasks: int
    completed_tasks: int
    duration_days: Optional[int]
    cover_image_url: Optional[str]
    icon: Optional[str] = None
    created_by_name: Optional[str]
    share_token: str
    view_count: int
    fork_count: int = 0
    created_at: datetime
