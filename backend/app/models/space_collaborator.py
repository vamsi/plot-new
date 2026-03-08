"""SpaceCollaborator model - sharing spaces with other users."""
from sqlalchemy import Column, String, Enum, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type
from app.models.enum import CollaboratorRole


class SpaceCollaborator(BaseModel):
    """SpaceCollaborator model - represents a user invited to collaborate on a space."""

    __tablename__ = "space_collaborators"
    __table_args__ = (
        Index("uq_space_collaborator_user", "space_id", "user_id", unique=True, postgresql_where="user_id IS NOT NULL"),
        Index("uq_space_collaborator_email", "space_id", "email", unique=True, postgresql_where="email IS NOT NULL AND user_id IS NULL"),
        Index("ix_space_collaborators_space_id", "space_id"),
        Index("ix_space_collaborators_user_id", "user_id"),
    )

    # Foreign keys
    space_id = Column(uuid_fk_type, ForeignKey("spaces.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    added_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Email for pending invites
    email = Column(String(255), nullable=True)

    # Role
    role = Column(
        Enum(CollaboratorRole, values_callable=lambda e: [m.value for m in e], create_type=False),
        default=CollaboratorRole.EDITOR,
        nullable=False,
    )

    # Relationships
    space = relationship("Space", back_populates="collaborators")
    user = relationship("User", foreign_keys=[user_id])
    added_by = relationship("User", foreign_keys=[added_by_id])
