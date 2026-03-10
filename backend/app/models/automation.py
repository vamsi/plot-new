"""Automation models — lightweight plot-scoped automations."""
from sqlalchemy import Column, String, Text, Integer, Boolean, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type, utcnow


class Automation(BaseModel):
    """A template-driven automation scoped to a single plot."""

    __tablename__ = "automations"
    __table_args__ = (
        Index("ix_automations_plot_id", "plot_id"),
        Index("ix_automations_created_by", "created_by_id"),
        Index("ix_automations_next_scheduled", "next_scheduled_at"),
    )

    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(200), nullable=False)
    icon = Column(String(10), default="\u2699\ufe0f")  # gear emoji
    is_enabled = Column(Boolean, default=True)
    template_key = Column(String(50), default="custom", nullable=False)  # overdue_digest, custom, etc.
    trigger_type = Column(String(20), default="manual", nullable=False)  # schedule | event | manual
    trigger_config = Column(json_type, default=dict)  # {cron, timezone} or {event_type, filters}
    prompt = Column(Text, default="")  # "Summarize all overdue tasks and post a comment"
    next_scheduled_at = Column(DateTime(timezone=True), nullable=True)
    run_count = Column(Integer, default=0)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    last_status = Column(String(20), nullable=True)

    # Hidden guardrails (not user-facing)
    max_actions = Column(Integer, default=15)
    max_tokens = Column(Integer, default=30000)

    # Relationships
    created_by = relationship("User")
    plot = relationship("Plot")
    runs = relationship(
        "AutomationRun",
        back_populates="automation",
        cascade="all, delete-orphan",
        order_by="AutomationRun.created_at.desc()",
    )


class AutomationRun(BaseModel):
    """Record of a single automation run."""

    __tablename__ = "automation_runs"
    __table_args__ = (
        Index("ix_automation_runs_automation_id", "automation_id"),
    )

    automation_id = Column(uuid_fk_type, ForeignKey("automations.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), default="running", nullable=False)  # running | completed | failed
    trigger_type = Column(String(20), nullable=False)  # what triggered this run
    actions_taken = Column(json_type, default=list)  # [{"action": "...", "summary": "..."}]
    result_summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    tokens_used = Column(Integer, default=0)
    run_steps = Column(json_type, default=list)  # [{step, type, content, tool?, args?, ...}]
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    automation = relationship("Automation", back_populates="runs")
