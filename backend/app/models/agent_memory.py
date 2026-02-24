"""Agent memory model for storing AI preferences and learned patterns."""
from sqlalchemy import Column, String, Float, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class AgentMemory(BaseModel):
    """Store per-user and per-plot AI preferences learned from user edits."""

    __tablename__ = "agent_memories"

    # Scope
    user_id = Column(
        uuid_fk_type,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    plot_id = Column(
        uuid_fk_type,
        ForeignKey("plots.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    # Memory content
    category = Column(String(50), nullable=False)   # tone, structure, domain, rejection, style
    key = Column(String(200), nullable=False)        # e.g. preferred_phase_style, rejected_task_pattern
    value = Column(json_type, nullable=False)        # Flexible JSON storage

    # Confidence scoring - increases with repeated signals
    confidence = Column(Float, nullable=False, default=0.5)

    # Relationships
    user = relationship("User")
    plot = relationship("Plot")

    __table_args__ = (
        Index("ix_agent_memories_user_plot", "user_id", "plot_id"),
        Index("ix_agent_memories_user_category", "user_id", "category"),
    )
