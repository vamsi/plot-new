"""Schemas for custom agents."""
from datetime import datetime
from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import BaseSchema, BaseResponseSchema

AgentToolKey = Literal[
    # Read tools
    "get_tasks",
    "get_task_detail",
    "get_plot_summary",
    # Write tools
    "create_task",
    "update_task_status",
    "update_task_priority",
    "update_due_date",
    "post_comment",
    "update_description",
    "assign_task",
    "update_task_title",
    "add_checklist_item",
    "set_start_date",
    "bulk_update_status",
    # Memory tools
    "recall_memory",
    "save_observation",
    # Output tools
    "send_notification",
    # Delegation tools
    "invoke_agent",
    "list_available_agents",
    "report_result",
]


# =============================================================================
# Trigger config schemas (Phase 2+3)
# =============================================================================

class TriggerConfig(BaseSchema):
    type: str  # "webhook", "event", "schedule"
    events: Optional[list[str]] = None  # For event triggers
    filters: Optional[dict] = None  # For event triggers
    cron: Optional[str] = None  # For schedule triggers
    timezone: Optional[str] = None  # For schedule triggers

    @field_validator("cron")
    @classmethod
    def validate_cron(cls, v: str | None) -> str | None:
        if v is not None:
            from croniter import croniter
            if not croniter.is_valid(v):
                raise ValueError(f"Invalid cron expression: {v}")
        return v


# =============================================================================
# Agent CRUD schemas
# =============================================================================

class AgentCreate(BaseSchema):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=1000)
    icon: str = Field(default="\U0001f916", max_length=10)
    plot_ids: list[UUID] = Field(default_factory=list)
    role: str = Field(default="custom", pattern="^(orchestrator|analyst|operator|creator|communicator|custom)$")


class AgentUpdate(BaseSchema):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=1000)
    icon: Optional[str] = Field(None, max_length=10)
    instructions: Optional[str] = None
    model: Optional[str] = None
    enabled_tools: Optional[list[AgentToolKey]] = None
    is_enabled: Optional[bool] = None
    plot_ids: Optional[list[UUID]] = None
    # Guardrails
    max_actions_per_run: Optional[int] = Field(None, ge=1, le=100)
    max_runs_per_hour: Optional[int] = Field(None, ge=1, le=200)
    max_tokens_per_run: Optional[int] = Field(None, ge=1000, le=200000)
    # Trigger config
    trigger_config: Optional[list[TriggerConfig]] = None
    # Approval workflow
    requires_approval: Optional[list[str]] = None
    # Hierarchical agent fields
    role: Optional[str] = Field(None, pattern="^(orchestrator|analyst|operator|creator|communicator|custom)$")
    can_be_invoked: Optional[bool] = None
    invocable_by: Optional[list[str]] = None
    agent_description: Optional[str] = None
    max_depth: Optional[int] = Field(None, ge=1, le=10)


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
    run_count: int
    last_run_at: Optional[datetime] = None
    # Guardrails
    max_actions_per_run: int = 20
    max_runs_per_hour: int = 30
    max_tokens_per_run: int = 50000
    # Trigger config
    trigger_config: list[dict] = Field(default_factory=list)
    # Approval workflow
    requires_approval: list[str] = Field(default_factory=list)
    # Scheduling
    next_scheduled_at: Optional[datetime] = None
    # Hierarchical agent fields
    role: str = "custom"
    is_system: bool = False
    plot_id: Optional[UUID] = None
    can_be_invoked: bool = True
    invocable_by: list[str] = Field(default_factory=list)
    agent_description: Optional[str] = None
    max_depth: int = 3


# =============================================================================
# Run schemas
# =============================================================================

class RunStepResponse(BaseSchema):
    """A single step in an agent run trace."""
    step: int
    type: str  # "thinking", "tool_call", "limit_reached", "token_limit_reached"
    content: Optional[str] = None
    tool: Optional[str] = None
    args: Optional[dict] = None
    result_summary: Optional[str] = None
    is_error: Optional[bool] = None


class AgentRunResponse(BaseResponseSchema):
    agent_id: UUID
    status: str
    trigger_payload: Optional[dict] = None
    actions_taken: list[dict] = Field(default_factory=list)
    run_steps: list[dict] = Field(default_factory=list)
    result_summary: Optional[str] = None
    error_message: Optional[str] = None
    tokens_used: int
    started_at: datetime
    finished_at: Optional[datetime] = None
    # Hierarchy fields
    root_run_id: Optional[UUID] = None
    parent_run_id: Optional[UUID] = None
    invocation_depth: int = 0
    invocation_input: Optional[dict] = None
    invocation_output: Optional[dict] = None
    token_budget: Optional[int] = None
    invocations: list["AgentInvocationResponse"] = Field(default_factory=list)


class AgentTestRequest(BaseSchema):
    payload: dict = Field(default_factory=dict)


class AgentInvocationResponse(BaseResponseSchema):
    """Response for a single agent invocation record."""
    caller_run_id: UUID
    callee_run_id: Optional[UUID] = None
    callee_agent_id: UUID
    task_description: str
    context: dict = Field(default_factory=dict)
    result: Optional[dict] = None
    status: str = "pending"
    depth: int
    token_budget: Optional[int] = None
    tokens_used: int = 0
    timeout_seconds: int = 120
    completed_at: Optional[datetime] = None


class AgentPendingActionResponse(BaseResponseSchema):
    """Response for a pending approval action."""
    run_id: UUID
    agent_id: UUID
    tool_name: str
    tool_args: dict = Field(default_factory=dict)
    status: str = "pending"
    reviewed_by_id: Optional[UUID] = None
    reviewed_at: Optional[datetime] = None
    result: Optional[dict] = None


class CrewMemberResponse(BaseResponseSchema):
    """Lightweight response for the crew panel."""
    name: str
    role: str
    icon: str
    agent_description: Optional[str] = None
    is_enabled: bool = True
    enabled_tools: list[str] = Field(default_factory=list)
    instructions: str = ""
    max_actions_per_run: int = 20
    max_tokens_per_run: int = 50000
    last_run_at: Optional[datetime] = None
    run_count: int = 0
    recent_runs: list[AgentRunResponse] = Field(default_factory=list)


class CrewMemberUpdate(BaseSchema):
    """Update schema for customizing a crew member."""
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    icon: Optional[str] = Field(None, max_length=10)
    agent_description: Optional[str] = None
    instructions: Optional[str] = None
    enabled_tools: Optional[list[AgentToolKey]] = None
    max_actions_per_run: Optional[int] = Field(None, ge=1, le=100)
    max_tokens_per_run: Optional[int] = Field(None, ge=1000, le=200000)
    is_enabled: Optional[bool] = None


class CrewTriggerRequest(BaseSchema):
    """Request to manually trigger the plot's orchestrator."""
    task: str = Field(default="Review the current state of this plot and take appropriate actions.")
    context: dict = Field(default_factory=dict)
