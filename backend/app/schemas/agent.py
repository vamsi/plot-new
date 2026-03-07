"""Schemas for custom agents."""
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import Field

from app.schemas.base import BaseSchema, BaseResponseSchema

AgentToolKey = Literal[
    "create_task",
    "update_task_status",
    "update_task_priority",
    "update_due_date",
    "post_comment",
    "update_description",
]


class AgentCreate(BaseSchema):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=1000)
    icon: str = Field(default="\U0001f916", max_length=10)
    plot_ids: list[UUID] = Field(default_factory=list)


class AgentUpdate(BaseSchema):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=1000)
    icon: Optional[str] = Field(None, max_length=10)
    instructions: Optional[str] = None
    model: Optional[str] = None
    enabled_tools: Optional[list[AgentToolKey]] = None
    is_enabled: Optional[bool] = None
    plot_ids: Optional[list[UUID]] = None


class AgentResponse(BaseResponseSchema):
    name: str
    description: Optional[str] = None
    icon: str
    plot_ids: list[UUID] = Field(default_factory=list)
    plot_names: list[str] = Field(default_factory=list)
    created_by_id: UUID
    instructions: str
    model: Optional[str] = None
    enabled_tools: list[str]
    trigger_type: str
    is_enabled: bool
    webhook_url: str
    webhook_token: str
    execution_count: int
    last_executed_at: Optional[datetime] = None


class AgentExecutionResponse(BaseResponseSchema):
    agent_id: UUID
    status: str
    trigger_payload: Optional[dict] = None
    actions_taken: list[dict]
    result_summary: Optional[str] = None
    error_message: Optional[str] = None
    tokens_used: int
    started_at: datetime
    finished_at: Optional[datetime] = None


class AgentTestRequest(BaseSchema):
    payload: dict = Field(default_factory=dict)
