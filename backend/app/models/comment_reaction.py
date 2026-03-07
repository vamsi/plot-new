"""CommentReaction model — emoji reactions on comments."""
from sqlalchemy import Column, String, ForeignKey, UniqueConstraint, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class CommentReaction(BaseModel):
    """An emoji reaction on a comment."""

    __tablename__ = "comment_reactions"
    __table_args__ = (
        UniqueConstraint("comment_id", "user_id", "emoji", name="uq_comment_reaction_user_emoji"),
        Index("ix_comment_reactions_comment", "comment_id"),
    )

    comment_id = Column(uuid_fk_type, ForeignKey("task_comments.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    emoji = Column(String(16), nullable=False)

    comment = relationship("TaskComment", backref="reactions")
    user = relationship("User")
