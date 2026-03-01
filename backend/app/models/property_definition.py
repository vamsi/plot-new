"""PropertyDefinition model - defines what properties a plot has."""
from sqlalchemy import (
    Column, String, Integer, Boolean, ForeignKey, Enum,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import PropertyType


class PropertyDefinition(BaseModel):
    """Defines a property (column) for tasks within a plot."""

    __tablename__ = "property_definitions"
    __table_args__ = (
        UniqueConstraint("plot_id", "slug", name="uq_propdef_plot_slug"),
        Index("ix_propdef_plot_order", "plot_id", "order"),
        Index("ix_propdef_plot_system", "plot_id", "system_key"),
    )

    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(150), nullable=False)
    slug = Column(String(80), nullable=False)
    property_type = Column(Enum(PropertyType), nullable=False)
    icon = Column(String(50), nullable=True)
    color = Column(String(7), nullable=True)
    is_required = Column(Boolean, default=False)
    is_system = Column(Boolean, default=False)
    system_key = Column(String(30), nullable=True)
    order = Column(Integer, default=0)
    config = Column(json_type, default=lambda: {})

    # Relationships
    plot = relationship("Plot", back_populates="property_definitions", foreign_keys=[plot_id])
    options = relationship(
        "SelectOption",
        back_populates="property_definition",
        cascade="all, delete-orphan",
        order_by="SelectOption.order",
        lazy="selectin",
    )
