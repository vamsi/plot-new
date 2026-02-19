"""DomainEvent model - log of all plot/task mutations for dispatch."""
from sqlalchemy import Column, String, Boolean, Integer, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class DomainEvent(BaseModel):
    """Log of a plot/task mutation event for integration dispatch."""

    __tablename__ = "domain_events"
    __table_args__ = (
        Index("ix_domain_events_dispatch", "is_dispatched", "created_at"),
        Index("ix_domain_events_plot_type", "plot_id", "event_type"),
    )

    event_type = Column(String(80), nullable=False, index=True)  # task.created, task.status_changed, etc.
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    payload = Column(json_type, nullable=False, default=lambda: {})
    is_dispatched = Column(Boolean, default=False, nullable=False)
    dispatch_count = Column(Integer, default=0, nullable=False)

    # Relationships
    plot = relationship("Plot")
    task = relationship("Task")
    user = relationship("User")
    deliveries = relationship("WebhookDelivery", back_populates="event", lazy="dynamic", cascade="all, delete-orphan")
