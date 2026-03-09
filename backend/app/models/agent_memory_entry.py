"""Agent Memory Entry — persistent memory for custom agents across runs."""
from sqlalchemy import Column, String, Text, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class AgentMemoryEntry(BaseModel):
    """A memory entry stored by or for a custom agent."""

    __tablename__ = "agent_memory_entries"
    __table_args__ = (
        Index("ix_agent_memory_entries_agent_id", "agent_id"),
        Index("ix_agent_memory_entries_agent_plot", "agent_id", "plot_id"),
    )

    agent_id = Column(uuid_fk_type, ForeignKey("custom_agents.id", ondelete="CASCADE"), nullable=False)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=True)  # null = agent-global
    memory_type = Column(String(30), nullable=False)  # "observation", "action_result", "summary"
    content = Column(Text, nullable=False)
    metadata_ = Column("metadata", json_type, default=dict)  # task IDs, dates, etc. (renamed to avoid Python builtin conflict)
    superseded_by_id = Column(uuid_fk_type, ForeignKey("agent_memory_entries.id", ondelete="SET NULL"), nullable=True)

    # Relationships
    agent = relationship("CustomAgent")
