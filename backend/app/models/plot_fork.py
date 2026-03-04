"""PlotFork model - audit trail for every fork of a shared plot."""
from sqlalchemy import Column, ForeignKey, String
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class PlotFork(BaseModel):
    """Records each fork event: who forked, when, from which share link, resulting plot."""

    __tablename__ = "plot_forks"

    # The plot that was forked (source)
    original_plot_id = Column(
        uuid_fk_type, ForeignKey("plots.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

    # The new plot created from the fork
    forked_plot_id = Column(
        uuid_fk_type, ForeignKey("plots.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

    # Which share link was used (NULL if duplicated by owner, not via share)
    share_id = Column(
        uuid_fk_type, ForeignKey("plot_shares.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

    # The share token at time of fork (denormalized so it survives share revocation)
    share_token = Column(String(32), nullable=True)

    # Who performed the fork
    forked_by_id = Column(
        uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

    # Relationships
    original_plot = relationship("Plot", foreign_keys=[original_plot_id])
    forked_plot = relationship("Plot", foreign_keys=[forked_plot_id])
    share = relationship("PlotShare", foreign_keys=[share_id])
    forked_by = relationship("User", foreign_keys=[forked_by_id])
