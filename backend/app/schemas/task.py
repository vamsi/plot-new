"""Task schemas."""
from datetime import date, datetime
from typing import Optional, List
from uuid import UUID
from pydantic import Field, field_validator
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import ActivityType

_VALID_PRIORITIES = {"urgent", "high", "medium", "low"}


def _validate_priority(v: str | None) -> str | None:
    """Accept valid priority strings or empty/null (clears priority)."""
    if not v:
        return None
    if v not in _VALID_PRIORITIES:
        raise ValueError(f"Invalid priority: {v!r}. Must be one of: {', '.join(sorted(_VALID_PRIORITIES))}")
    return v


class TaskCreate(BaseSchema):
    """Schema for creating a task."""

    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None
    status: str = "todo"
    priority: Optional[str] = None
    order: int = 0
    start_date: Optional[date] = None
    due_date: Optional[date] = None
    assigned_to_id: Optional[UUID] = None
    parent_task_id: Optional[UUID] = None
    dependency_ids: Optional[List[UUID]] = None

    _check_priority = field_validator("priority", mode="before")(_validate_priority)


class TaskUpdate(BaseSchema):
    """Schema for updating a task."""

    title: Optional[str] = Field(None, min_length=1, max_length=500)
    description: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    order: Optional[int] = None
    start_date: Optional[date] = None
    due_date: Optional[date] = None
    assigned_to_id: Optional[UUID] = None
    settings: Optional[dict] = None
    ai_suggestions: Optional[dict] = None

    _check_priority = field_validator("priority", mode="before")(_validate_priority)


class DependencyInfo(BaseSchema):
    """Info about a related task in a dependency relationship."""
    id: UUID
    task_id: UUID
    title: str
    status: str


class AddDependencyRequest(BaseSchema):
    """Request to add a dependency (blocked-by relationship)."""
    depends_on_id: UUID


class TaskResponse(BaseResponseSchema):
    """Task response schema."""

    title: str
    description: Optional[str]
    status: str
    priority: Optional[str] = None
    order: int
    sequence_number: int
    key: str  # e.g. "MC-1"
    start_date: Optional[date]
    due_date: Optional[date]
    ai_generated: bool
    ai_suggestions: dict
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
    description: Optional[str] = None
    status: str
    priority: Optional[str] = None
    order: int
    sequence_number: int
    key: str  # e.g. "MC-1"
    start_date: Optional[date]
    due_date: Optional[date]
    trashed_at: Optional[datetime] = None
    ai_suggestions: dict = {}
    assigned_to_id: Optional[UUID]
    dependency_count: int = 0
    artifact_count: int = 0
    comment_count: int = 0
    last_ai_message: Optional[str] = None
    blocked_by: List[DependencyInfo] = []
    blocking: List[DependencyInfo] = []
    properties: dict = {}


class TaskListWithContext(BaseResponseSchema):
    """Task list item with plot context for cross-plot listing."""

    title: str
    status: str
    priority: Optional[str] = None
    order: int
    sequence_number: int
    key: str  # e.g. "MC-1"
    start_date: Optional[date]
    due_date: Optional[date]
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


class TaskActivityPageResponse(BaseSchema):
    """Cursor-paginated task activity response."""

    entries: List[TaskActivityResponse]
    has_more: bool
    next_cursor: Optional[str] = None


class TaskDependencyUpdate(BaseSchema):
    """Schema for updating task dependencies."""

    add_dependency_ids: Optional[List[UUID]] = None
    remove_dependency_ids: Optional[List[UUID]] = None
