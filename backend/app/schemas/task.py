"""Task schemas."""
from datetime import date, datetime
from typing import Optional, List
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import ActivityType


class TaskCreate(BaseSchema):
    """Schema for creating a task."""

    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None
    status: str = "todo"
    priority: str = "medium"
    phase_id: Optional[UUID] = None
    order: int = 0
    start_date: Optional[date] = None
    due_date: Optional[date] = None
    assigned_to_id: Optional[UUID] = None
    parent_task_id: Optional[UUID] = None
    dependency_ids: Optional[List[UUID]] = None


class TaskUpdate(BaseSchema):
    """Schema for updating a task."""

    title: Optional[str] = Field(None, min_length=1, max_length=500)
    description: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    phase_id: Optional[UUID] = None
    order: Optional[int] = None
    start_date: Optional[date] = None
    due_date: Optional[date] = None
    assigned_to_id: Optional[UUID] = None
    settings: Optional[dict] = None
    is_done: Optional[bool] = None


class DependencyInfo(BaseSchema):
    """Info about a related task in a dependency relationship."""
    id: UUID
    task_id: UUID
    title: str
    status: str
    is_done: bool


class AddDependencyRequest(BaseSchema):
    """Request to add a dependency (blocked-by relationship)."""
    depends_on_id: UUID


class TaskResponse(BaseResponseSchema):
    """Task response schema."""

    title: str
    description: Optional[str]
    status: str
    priority: str
    phase_id: Optional[UUID]
    order: int
    start_date: Optional[date]
    due_date: Optional[date]
    ai_generated: bool
    ai_suggestions: dict
    is_done: bool
    trashed_at: Optional[datetime] = None
    plot_id: UUID
    assigned_to_id: Optional[UUID]
    parent_task_id: Optional[UUID]
    dependency_ids: List[UUID] = []
    blocked_by: List[DependencyInfo] = []
    blocking: List[DependencyInfo] = []
    properties: dict = {}


class TaskListResponse(BaseResponseSchema):
    """Task list item response."""

    title: str
    status: str
    priority: str
    phase_id: Optional[UUID]
    order: int
    start_date: Optional[date]
    due_date: Optional[date]
    is_done: bool
    trashed_at: Optional[datetime] = None
    ai_suggestions: dict = {}
    assigned_to_id: Optional[UUID]
    dependency_count: int = 0
    artifact_count: int = 0
    blocked_by: List[DependencyInfo] = []
    blocking: List[DependencyInfo] = []
    properties: dict = {}


class TaskListWithContext(BaseResponseSchema):
    """Task list item with plot context for cross-plot listing."""

    title: str
    status: str
    priority: str
    phase_id: Optional[UUID]
    order: int
    start_date: Optional[date]
    due_date: Optional[date]
    is_done: bool
    ai_suggestions: dict = {}
    assigned_to_id: Optional[UUID]
    dependency_count: int = 0
    artifact_count: int = 0
    properties: dict = {}
    plot_id: UUID
    plot_name: str


class TaskActivityResponse(BaseResponseSchema):
    """Task activity response schema."""

    task_id: UUID
    user_id: Optional[UUID]
    activity_type: ActivityType
    description: Optional[str]
    old_value: Optional[dict]
    new_value: Optional[dict]
    metadata: dict


class TaskDependencyUpdate(BaseSchema):
    """Schema for updating task dependencies."""

    add_dependency_ids: Optional[List[UUID]] = None
    remove_dependency_ids: Optional[List[UUID]] = None
