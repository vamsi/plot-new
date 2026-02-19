"""PlotCollaborator model - authenticated plot collaboration."""
from sqlalchemy import Column, String, Enum, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type
from app.models.enum import CollaboratorRole


class PlotCollaborator(BaseModel):
    """PlotCollaborator model - represents a user invited to collaborate on a plot."""

    __tablename__ = "plot_collaborators"
    __table_args__ = (
        # Partial unique indexes defined in migration 0003; declared here for awareness
        Index("uq_plot_collaborator_user", "plot_id", "user_id", unique=True, postgresql_where="user_id IS NOT NULL"),
        Index("uq_plot_collaborator_email", "plot_id", "email", unique=True, postgresql_where="email IS NOT NULL AND user_id IS NULL"),
        Index("ix_plot_collaborators_plot_id", "plot_id"),
        Index("ix_plot_collaborators_user_id", "user_id"),
        Index("ix_plot_collaborators_email", "email", postgresql_where="email IS NOT NULL AND user_id IS NULL"),
    )

    # Foreign keys
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    added_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Email — always present (for both resolved and pending invites)
    email = Column(String(255), nullable=True)

    # Role
    role = Column(
        Enum(CollaboratorRole, values_callable=lambda e: [m.value for m in e], create_type=False),
        default=CollaboratorRole.EDITOR,
        nullable=False,
    )

    # Relationships
    plot = relationship("Plot", back_populates="collaborators")
    user = relationship("User", foreign_keys=[user_id])
    added_by = relationship("User", foreign_keys=[added_by_id])
