"""Base schemas."""
from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict


class BaseSchema(BaseModel):
    """Base schema with common config."""

    model_config = ConfigDict(from_attributes=True)


class TimestampSchema(BaseSchema):
    """Schema with timestamps."""

    created_at: datetime
    updated_at: datetime


class IDSchema(BaseSchema):
    """Schema with ID."""

    id: UUID


class BaseResponseSchema(IDSchema, TimestampSchema):
    """Base response schema with ID and timestamps."""

    pass


class PaginationParams(BaseSchema):
    """Pagination parameters."""

    page: int = 1
    per_page: int = 20
    order_by: Optional[str] = None
    order_dir: str = "desc"


class PaginatedResponse(BaseSchema):
    """Paginated response wrapper."""

    items: list
    total: int
    page: int
    per_page: int
    pages: int
