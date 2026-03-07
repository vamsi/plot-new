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
    execution_count = Column(Integer, default=0)
    last_executed_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    created_by = relationship("User")
    executions = relationship(
        "AgentExecution",
        back_populates="agent",
        cascade="all, delete-orphan",
        order_by="AgentExecution.created_at.desc()",
    )


class AgentExecution(BaseModel):
    """Record of a single agent execution."""

    __tablename__ = "agent_executions"
    __table_args__ = (
        Index("ix_agent_executions_agent_id", "agent_id"),
    )

    agent_id = Column(uuid_fk_type, ForeignKey("custom_agents.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), default="running", nullable=False)
    trigger_payload = Column(json_type, nullable=True)
    actions_taken = Column(json_type, default=list)  # [{"action": "create_task", "summary": "..."}]
    result_summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    tokens_used = Column(Integer, default=0)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    agent = relationship("CustomAgent", back_populates="executions")
