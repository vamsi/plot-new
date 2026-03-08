"""SpaceFavorite model - per-user space favorite tracking."""
from sqlalchemy import Column, ForeignKey, UniqueConstraint, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class SpaceFavorite(BaseModel):
    """Tracks which users have favorited which spaces."""

    __tablename__ = "space_favorites"
    __table_args__ = (
        UniqueConstraint("space_id", "user_id", name="uq_space_favorite"),
        Index("ix_space_favorites_space_id", "space_id"),
        Index("ix_space_favorites_user_id", "user_id"),
    )

    space_id = Column(uuid_fk_type, ForeignKey("spaces.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    # Relationships
    space = relationship("Space")
    user = relationship("User")
