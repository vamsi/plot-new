"""PropertyDefinition model - defines what properties a plan has."""
from sqlalchemy import (
    Column, String, Integer, Boolean, ForeignKey, Enum,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import PropertyType


class PropertyDefinition(BaseModel):
    """Defines a property (column) for tasks within a plan."""

    __tablename__ = "property_definitions"
    __table_args__ = (
        UniqueConstraint("plan_id", "slug", name="uq_propdef_plan_slug"),
        Index("ix_propdef_plan_order", "plan_id", "order"),
        Index("ix_propdef_plan_system", "plan_id", "system_key"),
    )

    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(150), nullable=False)
    slug = Column(String(80), nullable=False)
    property_type = Column(Enum(PropertyType), nullable=False)
    icon = Column(String(50), nullable=True)
    color = Column(String(7), nullable=True)
    is_required = Column(Boolean, default=False)
    is_system = Column(Boolean, default=False)
    system_key = Column(String(30), nullable=True)
    order = Column(Integer, default=0)
    config = Column(json_type, default=dict)

    # Relationships
    plan = relationship("Plan", back_populates="property_definitions")
    options = relationship(
        "SelectOption",
        back_populates="property_definition",
        cascade="all, delete-orphan",
        order_by="SelectOption.order",
        lazy="selectin",
    )
