"""Agent Pending Action — actions queued for human approval."""
from sqlalchemy import Column, String, Text, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class AgentPendingAction(BaseModel):
    """An agent action awaiting human approval before execution."""

    __tablename__ = "agent_pending_actions"
    __table_args__ = (
        Index("ix_agent_pending_actions_agent_id", "agent_id"),
        Index("ix_agent_pending_actions_status", "status"),
    )

    run_id = Column(uuid_fk_type, ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=False)
    agent_id = Column(uuid_fk_type, ForeignKey("custom_agents.id", ondelete="CASCADE"), nullable=False)
    tool_name = Column(String(50), nullable=False)
    tool_args = Column(json_type, default=dict)
    status = Column(String(20), default="pending", nullable=False)  # pending, approved, rejected
    reviewed_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    result = Column(json_type, nullable=True)  # Tool execution result after approval

    # Relationships
    agent = relationship("CustomAgent")
    run = relationship("AgentRun")
    reviewed_by = relationship("User")
