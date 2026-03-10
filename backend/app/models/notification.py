"""Notification model — proactive AI-generated suggestions and alerts."""
import enum

from sqlalchemy import Column, DateTime, String, Boolean, ForeignKey, Text, Index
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
    # Event-driven notification types (dispatchers added incrementally)
    TASK_ASSIGNED = "task_assigned"                     # Task was assigned to user (reserved)
    TASK_COMPLETED = "task_completed"                   # Task was completed by someone
    COMMENT_ADDED = "comment_added"                     # Comment added to a thread (reserved)
    COLLABORATOR_JOINED = "collaborator_joined"         # New collaborator joined the plot
    PLOT_SHARED = "plot_shared"                         # Plot was shared with user (reserved)
    AGENT_REPORT = "agent_report"                       # Agent run report / approval request
    AUTOMATION_REPORT = "automation_report"             # Automation run report


class Notification(BaseModel):
    """A proactive notification sent to a user about their plot."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_archived", "user_id", "is_archived", "is_read", "created_at"),
    )

    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)
    actor_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    notification_type = Column(String(50), nullable=False)

    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=False)
    action_label = Column(String(100), nullable=True)
    action_url = Column(String(500), nullable=True)
    extra_data = Column(json_type, default=dict)

    is_read = Column(Boolean, default=False, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False)
    is_emailed = Column(Boolean, default=False, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    user = relationship("User", foreign_keys=[user_id], lazy="select")
    actor = relationship("User", foreign_keys=[actor_id], lazy="select")
    plot = relationship("Plot", lazy="select")
