"""TaskComment model — unified comment stream for tasks."""
from sqlalchemy import Column, String, Text, Boolean, ForeignKey, Enum, DateTime, Index
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID, ARRAY

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import AuthorType, ContentType


class TaskComment(BaseModel):
    """A comment on a task — human, agent, or system."""

    __tablename__ = "task_comments"
    __table_args__ = (
        Index("ix_task_comments_task_created", "task_id", "created_at"),
        Index("ix_task_comments_parent", "parent_comment_id"),
        Index("ix_task_comments_author_type", "author_type"),
    )

    # Content
    body = Column(Text, nullable=False)
    body_html = Column(Text, nullable=True)

    # Author identity
    author_type = Column(
        Enum(AuthorType, values_callable=lambda e: [x.value for x in e]),
        default=AuthorType.USER, nullable=False,
    )
    content_type = Column(
        Enum(ContentType, name="contenttype", values_callable=lambda e: [x.value for x in e]),
        default=ContentType.TEXT, nullable=False,
    )

    # Agent-specific structured payload for rich cards
    structured_data = Column(json_type, nullable=True)

    # Mentions
    mentioned_user_ids = Column(ARRAY(UUID(as_uuid=True)), default=list, nullable=False, server_default="{}")
    mentions_agent = Column(Boolean, default=False, nullable=False)

    # Reply support (one level only)
    parent_comment_id = Column(uuid_fk_type, ForeignKey("task_comments.id", ondelete="CASCADE"), nullable=True)

    # Soft delete
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    # Foreign keys
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    task = relationship("Task", back_populates="comments")
    user = relationship("User")
    parent_comment = relationship("TaskComment", remote_side="TaskComment.id", backref="replies")
