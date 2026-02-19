"""Property system schemas."""
from typing import Optional, List
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import PropertyType


class SelectOptionResponse(BaseResponseSchema):
    """Select option response."""

    property_id: UUID
    value: str
    label: str
    color: Optional[str] = None
    icon: Optional[str] = None
    description: Optional[str] = None
    order: int
    is_default: bool
    meta: dict = {}


class PropertyDefinitionResponse(BaseResponseSchema):
    """Property definition response."""

    plot_id: UUID
    name: str
    slug: str
    property_type: PropertyType
    icon: Optional[str] = None
    color: Optional[str] = None
    is_required: bool
    is_system: bool
    system_key: Optional[str] = None
    order: int
    config: dict = {}
    options: List[SelectOptionResponse] = []


class PropertyDefinitionCreate(BaseSchema):
    """Schema for creating a property definition."""

    name: str = Field(..., min_length=1, max_length=150)
    slug: str = Field(..., min_length=1, max_length=80, pattern=r"^[a-z0-9_-]+$")
    property_type: PropertyType
    icon: Optional[str] = None
    color: Optional[str] = None
    is_required: bool = False
    order: Optional[int] = None
    config: dict = {}
    options: Optional[List["SelectOptionCreate"]] = None


class PropertyDefinitionUpdate(BaseSchema):
    """Schema for updating a property definition."""

    name: Optional[str] = Field(None, min_length=1, max_length=150)
    slug: Optional[str] = Field(None, min_length=1, max_length=80, pattern=r"^[a-z0-9_-]+$")
    icon: Optional[str] = None
    color: Optional[str] = None
    is_required: Optional[bool] = None
    order: Optional[int] = None
    config: Optional[dict] = None


class SelectOptionCreate(BaseSchema):
    """Schema for creating a select option."""

    value: str = Field(..., min_length=1, max_length=100)
    label: str = Field(..., min_length=1, max_length=150)
    color: Optional[str] = None
    icon: Optional[str] = None
    description: Optional[str] = None
    order: Optional[int] = None
    is_default: bool = False
    meta: dict = {}


class SelectOptionUpdate(BaseSchema):
    """Schema for updating a select option."""

    value: Optional[str] = Field(None, min_length=1, max_length=100)
    label: Optional[str] = Field(None, min_length=1, max_length=150)
    color: Optional[str] = None
    icon: Optional[str] = None
    description: Optional[str] = None
    order: Optional[int] = None
    is_default: Optional[bool] = None
    meta: Optional[dict] = None


class PropertyValueSet(BaseSchema):
    """Schema for setting a property value on a task."""

    value_text: Optional[str] = None
    value_number: Optional[float] = None
    value_date: Optional[str] = None
    value_bool: Optional[bool] = None
    value_option_id: Optional[UUID] = None
    value_user_id: Optional[UUID] = None


class PropertyValueResponse(BaseResponseSchema):
    """Property value response (inline in task)."""

    property_id: UUID
    value_text: Optional[str] = None
    value_number: Optional[float] = None
    value_date: Optional[str] = None
    value_bool: Optional[bool] = None
    value_option_id: Optional[UUID] = None
    value_user_id: Optional[UUID] = None
    option: Optional[SelectOptionResponse] = None


class MultiSelectValueSet(BaseSchema):
    """Schema for setting multi-select values on a task property."""

    option_ids: List[UUID]


class MultiSelectValueResponse(BaseSchema):
    """Response for multi-select value sync."""

    property_id: UUID
    option_ids: List[UUID]
    options: List[SelectOptionResponse] = []


class PropertyReorderItem(BaseSchema):
    """Item for bulk reorder."""

    id: UUID
    order: int
