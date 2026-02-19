"""SelectOption model - options for select/multi_select properties."""
from sqlalchemy import (
    Column, String, Text, Integer, Boolean, ForeignKey,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class SelectOption(BaseModel):
    """An option value for a select or multi_select property."""

    __tablename__ = "select_options"
    __table_args__ = (
        UniqueConstraint("property_id", "value", name="uq_selopt_prop_value"),
        Index("ix_selopt_prop_order", "property_id", "order"),
    )

    property_id = Column(uuid_fk_type, ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True)
    value = Column(String(100), nullable=False)
    label = Column(String(150), nullable=False)
    color = Column(String(7), nullable=True)
    icon = Column(String(50), nullable=True)
    description = Column(Text, nullable=True)
    order = Column(Integer, default=0)
    is_default = Column(Boolean, default=False)
    meta = Column(json_type, default=lambda: {})

    # Relationships
    property_definition = relationship("PropertyDefinition", back_populates="options")
