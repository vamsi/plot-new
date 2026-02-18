"""PropertyValue model - task-level property values with typed columns."""
from sqlalchemy import (
    Column, Text, Date, Boolean, ForeignKey, Numeric,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class PropertyValue(BaseModel):
    """Stores a single property value for a task."""

    __tablename__ = "property_values"
    __table_args__ = (
        UniqueConstraint("task_id", "property_id", name="uq_propval_task_prop"),
        Index("ix_propval_prop_option", "property_id", "value_option_id"),
        Index("ix_propval_prop_date", "property_id", "value_date"),
        Index("ix_propval_prop_number", "property_id", "value_number"),
    )

    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    property_id = Column(uuid_fk_type, ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True)
    value_text = Column(Text, nullable=True)
    value_number = Column(Numeric(12, 2), nullable=True)
    value_date = Column(Date, nullable=True)
    value_bool = Column(Boolean, nullable=True)
    value_option_id = Column(uuid_fk_type, ForeignKey("select_options.id", ondelete="SET NULL"), nullable=True, index=True)
    value_user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    task = relationship("Task", back_populates="property_values")
    property_definition = relationship("PropertyDefinition")
    option = relationship("SelectOption")
    user = relationship("User", foreign_keys=[value_user_id])
