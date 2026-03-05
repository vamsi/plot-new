"""Notification model — proactive AI-generated suggestions and alerts."""
import enum

from sqlalchemy import Column, DateTime, String, Boolean, ForeignKey, Text
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class NotificationType(str, enum.Enum):
    """Types of proactive notifications."""
    DEADLINE_APPROACHING = "deadline_approaching"       # Task due date is soon
    TASKS_OVERDUE = "tasks_overdue"                     # Tasks past their due date
    PROGRESS_REPORT = "progress_report"                 # Weekly/periodic progress summary
    ARTIFACT_SUGGESTION = "artifact_suggestion"          # Suggest generating an artifact
    DEPENDENCY_UNBLOCKED = "dependency_unblocked"       # A blocking task was completed
    MILESTONE_REACHED = "milestone_reached"             # Phase completed or significant progress
    STALE_PLOT = "stale_plot"                           # No activity for a while
    COLLABORATOR_ACTIVITY = "collaborator_activity"     # Collaborator completed something


class Notification(BaseModel):
    """A proactive notification sent to a user about their plot."""

    __tablename__ = "notifications"

    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)

    notification_type = Column(String(50), nullable=False)

    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=False)
    action_label = Column(String(100), nullable=True)
    action_url = Column(String(500), nullable=True)
    extra_data = Column(json_type, default=dict)

    is_read = Column(Boolean, default=False, nullable=False)
    is_emailed = Column(Boolean, default=False, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    user = relationship("User", lazy="select")
    plot = relationship("Plot", lazy="select")
