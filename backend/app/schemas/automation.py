"""Pydantic schemas for Automations."""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class AutomationCreate(BaseModel):
    """Create an automation (from template or custom)."""
    template_key: str = "custom"
    name: Optional[str] = None  # If None, uses template default
    icon: Optional[str] = None
    prompt: Optional[str] = None
    trigger_type: Optional[str] = None  # schedule | event | manual
    trigger_config: Optional[dict] = None


class AutomationUpdate(BaseModel):
    """Update an automation."""
    name: Optional[str] = None
    icon: Optional[str] = None
    prompt: Optional[str] = None
    trigger_type: Optional[str] = None
    trigger_config: Optional[dict] = None
    is_enabled: Optional[bool] = None


class AutomationResponse(BaseModel):
    """Automation detail response."""
    id: UUID
    plot_id: UUID
    created_by_id: UUID
    name: str
    icon: str
    is_enabled: bool
    template_key: str
    trigger_type: str
    trigger_config: dict
    prompt: str
    next_scheduled_at: Optional[datetime] = None
    run_count: int
    last_run_at: Optional[datetime] = None
    last_status: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AutomationRunResponse(BaseModel):
    """Automation run detail response."""
    id: UUID
    automation_id: UUID
    status: str
    trigger_type: str
    actions_taken: list
    result_summary: Optional[str] = None
    error_message: Optional[str] = None
    tokens_used: int
    run_steps: list = Field(default_factory=list)
    started_at: datetime
    finished_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AutomationTestRequest(BaseModel):
    """Request for test running an automation."""
    payload: Optional[dict] = None


class AutomationTemplateResponse(BaseModel):
    """Template info response."""
    key: str
    name: str
    icon: str
    trigger_type: str
    trigger_config: dict
    prompt: str
    description: str
