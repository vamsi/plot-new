"""MultiSelectValue model - junction table for multi_select property type."""
from sqlalchemy import (
    Column, ForeignKey,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class MultiSelectValue(BaseModel):
    """Junction table: one row per selected option for a multi_select property on a task."""

    __tablename__ = "multi_select_values"
    __table_args__ = (
        UniqueConstraint("task_id", "property_id", "option_id", name="uq_multisel_task_prop_opt"),
        Index("ix_multisel_prop_option", "property_id", "option_id"),
        Index("ix_multisel_task_prop", "task_id", "property_id"),
    )

    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    property_id = Column(uuid_fk_type, ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True)
    option_id = Column(uuid_fk_type, ForeignKey("select_options.id", ondelete="CASCADE"), nullable=False, index=True)

    # Relationships
    task = relationship("Task", back_populates="multi_select_values")
    property_definition = relationship("PropertyDefinition")
    option = relationship("SelectOption")
