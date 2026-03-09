"""Custom Agent models — user-defined agents with webhook triggers."""
from sqlalchemy import Column, String, Text, Integer, Boolean, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type, utcnow


class CustomAgent(BaseModel):
    """A user-configured agent that runs automatically when triggered."""

    __tablename__ = "custom_agents"
    __table_args__ = (
        Index("ix_custom_agents_webhook_token", "webhook_token", unique=True),
        Index("ix_custom_agents_created_by", "created_by_id"),
    )

    name = Column(String(200), nullable=False)
    description = Column(String(1000), nullable=True)
    icon = Column(String(10), default="\U0001f916")  # robot emoji
    plot_ids = Column(json_type, default=list)  # [] = all plots, ["uuid1", "uuid2"] = specific
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    instructions = Column(Text, default="")
    model = Column(String(100), nullable=True)  # None = use system default
    enabled_tools = Column(json_type, default=list)  # ["create_task", "update_task_status", ...]
    trigger_type = Column(String(20), default="webhook", nullable=False)
    is_enabled = Column(Boolean, default=True)
    webhook_token = Column(String(64), unique=True, nullable=False)
    run_count = Column(Integer, default=0)
    last_run_at = Column(DateTime(timezone=True), nullable=True)

    # Guardrails
    max_actions_per_run = Column(Integer, default=20)
    max_runs_per_hour = Column(Integer, default=30)
    max_tokens_per_run = Column(Integer, default=50000)

    # Trigger config (Phase 2: event/schedule triggers)
    trigger_config = Column(json_type, default=list)  # [{"type": "webhook"}, {"type": "event", ...}]

    # Approval workflow (Phase 5)
    requires_approval = Column(json_type, default=list)  # ["bulk_update_status", "assign_task", ...]

    # Scheduling (Phase 3)
    next_scheduled_at = Column(DateTime(timezone=True), nullable=True)

    # Hierarchical agent system
    role = Column(String(30), default="custom", nullable=False)  # orchestrator, analyst, operator, creator, communicator, custom
    is_system = Column(Boolean, default=False)  # true for auto-created crew members
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=True)  # set for crew members, null for custom agents
    can_be_invoked = Column(Boolean, default=True)  # can other agents invoke this one?
    invocable_by = Column(json_type, default=list)  # [] = any, ["uuid1"] = specific only
    agent_description = Column(Text, nullable=True)  # shown when this agent appears as a tool
    max_depth = Column(Integer, default=3)  # max invocation nesting depth

    # Relationships
    created_by = relationship("User")
    plot = relationship("Plot", foreign_keys=[plot_id])
    runs = relationship(
        "AgentRun",
        back_populates="agent",
        cascade="all, delete-orphan",
        order_by="AgentRun.created_at.desc()",
    )


class AgentRun(BaseModel):
    """Record of a single agent run."""

    __tablename__ = "agent_runs"
    __table_args__ = (
        Index("ix_agent_runs_agent_id", "agent_id"),
    )

    agent_id = Column(uuid_fk_type, ForeignKey("custom_agents.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), default="running", nullable=False)
    trigger_payload = Column(json_type, nullable=True)
    actions_taken = Column(json_type, default=list)  # [{"action": "create_task", "summary": "..."}]
    result_summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    tokens_used = Column(Integer, default=0)
    run_steps = Column(json_type, default=list)  # [{step, type, content, tool?, args?, ...}]
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    # Hierarchical invocation tracking
    root_run_id = Column(uuid_fk_type, ForeignKey("agent_runs.id", ondelete="SET NULL"), nullable=True)
    parent_run_id = Column(uuid_fk_type, ForeignKey("agent_runs.id", ondelete="SET NULL"), nullable=True)
    invocation_depth = Column(Integer, default=0)
    invocation_input = Column(json_type, nullable=True)  # task + context from parent
    invocation_output = Column(json_type, nullable=True)  # structured result returned to parent
    token_budget = Column(Integer, nullable=True)  # allocated by parent

    # Relationships
    agent = relationship("CustomAgent", back_populates="runs")


class AgentInvocation(BaseModel):
    """Record of one agent invoking another during a run."""

    __tablename__ = "agent_invocations"
    __table_args__ = (
        Index("ix_agent_invocations_caller", "caller_run_id"),
        Index("ix_agent_invocations_callee", "callee_run_id"),
    )

    caller_run_id = Column(uuid_fk_type, ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=False)
    callee_run_id = Column(uuid_fk_type, ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=True)
    callee_agent_id = Column(uuid_fk_type, ForeignKey("custom_agents.id", ondelete="CASCADE"), nullable=False)
    task_description = Column(Text, nullable=False)
    context = Column(json_type, default=dict)
    result = Column(json_type, nullable=True)
    status = Column(String(20), default="pending", nullable=False)  # pending, running, completed, failed, timeout
    depth = Column(Integer, nullable=False)
    token_budget = Column(Integer, nullable=True)
    tokens_used = Column(Integer, default=0)
    timeout_seconds = Column(Integer, default=120)
    completed_at = Column(DateTime(timezone=True), nullable=True)
