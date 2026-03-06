"""
Eager-Loading Strategies
========================
Single source of truth for SQLAlchemy eager-load option tuples.

Import the strategy you need instead of redeclaring joinedload/selectinload
chains at every query site.
"""

from sqlalchemy.orm import joinedload, selectinload

from app.models.task import Task, TaskDependency
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.property_definition import PropertyDefinition


# Full task with all relationships (used by task detail endpoints, dependencies.py)
TASK_FULL = (
    joinedload(Task.plot),
    selectinload(Task.dependencies),
    selectinload(Task.property_values).selectinload(PropertyValue.option),
    selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
    selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
    selectinload(Task.blocked_by_links).selectinload(TaskDependency.depends_on_ref),
    selectinload(Task.blocking_links).selectinload(TaskDependency.task_ref),
)

# Task with property values only (used by AI engine for reading task properties)
TASK_WITH_PROPERTIES = (
    selectinload(Task.property_values).selectinload(PropertyValue.option),
    selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
)

# Import Plot lazily to avoid circular imports; provide a function instead.
def plot_property_options():
    """Eager-load options for Plot queries that need property definitions + options."""
    from app.models.plot import Plot
    return (
        selectinload(Plot.property_definitions).selectinload(PropertyDefinition.options),
    )


# Task list query options (no blocked_by/blocking links, used in cross-plot listing)
TASK_LIST = (
    selectinload(Task.dependencies),
    selectinload(Task.property_values).selectinload(PropertyValue.option),
    selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
    selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
)

# Minimal task with only property values for duplication
TASK_FOR_DUPLICATION = (
    selectinload(Task.property_values),
)
