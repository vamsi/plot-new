"""
System Property Service
=======================
Centralizes creation and dual-write logic for system properties
(phase, status, priority, due_date, assigned_to).
"""
import uuid as _uuid
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.task import Task
from app.models.enum import PropertyType


# Default options for system SELECT properties
STATUS_DEFAULT_OPTIONS = [
    {"value": "todo", "label": "Backlog", "color": "#94a3b8"},
    {"value": "in_progress", "label": "In Progress", "color": "#3b82f6"},
    {"value": "done", "label": "Done", "color": "#22c55e"},
    {"value": "blocked", "label": "Blocked", "color": "#ef4444"},
    {"value": "cancelled", "label": "Cancelled", "color": "#6b7280"},
]

PRIORITY_DEFAULT_OPTIONS = [
    {"value": "critical", "label": "Critical", "color": "#dc2626"},
    {"value": "high", "label": "High", "color": "#f97316"},
    {"value": "medium", "label": "Medium", "color": "#eab308"},
    {"value": "low", "label": "Low", "color": "#22c55e"},
]

SYSTEM_PROPERTY_DEFS = {
    "phase": {"type": PropertyType.SELECT, "order": 0, "name": "Phase"},
    "status": {
        "type": PropertyType.SELECT,
        "order": 1,
        "name": "Status",
        "default_options": STATUS_DEFAULT_OPTIONS,
    },
    "priority": {
        "type": PropertyType.SELECT,
        "order": 2,
        "name": "Priority",
        "default_options": PRIORITY_DEFAULT_OPTIONS,
    },
    "due_date": {"type": PropertyType.DATE, "order": 3, "name": "Due Date"},
    "assigned_to": {"type": PropertyType.PERSON, "order": 4, "name": "Assignee"},
}


async def ensure_system_properties(
    db: AsyncSession, plot_id: UUID
) -> tuple[dict[str, PropertyDefinition], dict[str, dict[str, object]]]:
    """
    Idempotently create system PropertyDefinitions for a plot.

    Returns:
        (props, option_maps)
        - props: {system_key: PropertyDefinition}
        - option_maps: {system_key: {option_value: option_id}} for SELECT types
          Only populated for newly created properties. Caller should load
          existing options separately if needed.
    """
    # Load existing system properties
    result = await db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.plot_id == plot_id,
            PropertyDefinition.is_system == True,
        )
    )
    existing = {pd.system_key: pd for pd in result.scalars().all()}

    created = {}
    new_defs = []
    option_maps: dict[str, dict[str, object]] = {}

    for key, spec in SYSTEM_PROPERTY_DEFS.items():
        if key in existing:
            created[key] = existing[key]
            continue

        pd = PropertyDefinition(
            plot_id=plot_id,
            name=spec["name"],
            slug=key.replace("_", "-"),
            property_type=spec["type"],
            is_system=True,
            system_key=key,
            order=spec["order"],
        )
        db.add(pd)
        new_defs.append((key, pd, spec))
        created[key] = pd

    if new_defs:
        await db.flush()  # Single flush for all new PropertyDefinitions

        # Create default options with pre-generated UUIDs (no extra flush needed)
        for key, pd, spec in new_defs:
            if "default_options" in spec:
                val_to_id: dict[str, object] = {}
                for i, opt_data in enumerate(spec["default_options"]):
                    opt_id = _uuid.uuid4()
                    opt = SelectOption(
                        id=opt_id,
                        property_id=pd.id,
                        value=opt_data["value"],
                        label=opt_data["label"],
                        color=opt_data["color"],
                        order=i,
                    )
                    db.add(opt)
                    val_to_id[opt_data["value"]] = opt_id
                option_maps[key] = val_to_id

    return created, option_maps


async def sync_task_columns_to_properties(
    db: AsyncSession,
    task: Task,
    plot_id: UUID,
    changed_fields: set[str],
) -> None:
    """
    Column -> PropertyValue direction.
    Called from tasks.py after column update.
    Syncs task.status, task.priority, task.phase_id, task.due_date,
    task.assigned_to_id to their corresponding PropertyValues.
    """
    if not changed_fields:
        return

    # Map of field -> system_key
    FIELD_TO_KEY = {
        "status": "status",
        "priority": "priority",
        "phase_id": "phase",
        "due_date": "due_date",
        "assigned_to_id": "assigned_to",
    }

    keys_to_sync = {
        FIELD_TO_KEY[f] for f in changed_fields if f in FIELD_TO_KEY
    }
    if not keys_to_sync:
        return

    # Load relevant system property defs
    result = await db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.plot_id == plot_id,
            PropertyDefinition.is_system == True,
            PropertyDefinition.system_key.in_(keys_to_sync),
        )
    )
    prop_defs = {pd.system_key: pd for pd in result.scalars().all()}

    # Batch-load existing PropertyValues for this task + these properties
    pv_result = await db.execute(
        select(PropertyValue).where(
            PropertyValue.task_id == task.id,
            PropertyValue.property_id.in_([pd.id for pd in prop_defs.values()]),
        )
    )
    existing_pvs = {pv.property_id: pv for pv in pv_result.scalars().all()}

    for key in keys_to_sync:
        pd = prop_defs.get(key)
        if not pd:
            continue

        if key == "phase":
            _upsert_select_pv(db, task.id, pd, task.phase_id, existing_pvs)
        elif key == "status":
            option_id = await _find_option_by_value(db, pd.id, task.status)
            _upsert_select_pv(db, task.id, pd, option_id, existing_pvs)
        elif key == "priority":
            option_id = await _find_option_by_value(db, pd.id, task.priority)
            _upsert_select_pv(db, task.id, pd, option_id, existing_pvs)
        elif key == "due_date":
            _upsert_date_pv(db, task.id, pd, task.due_date, existing_pvs)
        elif key == "assigned_to":
            _upsert_person_pv(db, task.id, pd, task.assigned_to_id, existing_pvs)


async def sync_property_to_task_column(
    db: AsyncSession, task: Task, prop_def: PropertyDefinition, value_data: dict
) -> None:
    """
    PropertyValue -> Column direction.
    Called from properties.py after value set.
    """
    key = prop_def.system_key
    if not key:
        return

    if key == "phase":
        task.phase_id = value_data.get("value_option_id")
    elif key == "status":
        # Look up the SelectOption to get the string value
        option_id = value_data.get("value_option_id")
        if option_id:
            result = await db.execute(
                select(SelectOption).where(SelectOption.id == option_id)
            )
            opt = result.scalar_one_or_none()
            if opt:
                task.status = opt.value
                task.is_done = opt.value == "done"
    elif key == "priority":
        option_id = value_data.get("value_option_id")
        if option_id:
            result = await db.execute(
                select(SelectOption).where(SelectOption.id == option_id)
            )
            opt = result.scalar_one_or_none()
            if opt:
                task.priority = opt.value
    elif key == "due_date":
        task.due_date = value_data.get("value_date")
    elif key == "assigned_to":
        task.assigned_to_id = value_data.get("value_user_id")


# --- Internal helpers ---

async def _find_option_by_value(
    db: AsyncSession, property_id: UUID, value: str | None
) -> UUID | None:
    """Find a SelectOption.id by its value string."""
    if not value:
        return None
    result = await db.execute(
        select(SelectOption.id).where(
            SelectOption.property_id == property_id,
            SelectOption.value == value,
        ).limit(1)
    )
    return result.scalar_one_or_none()


def _upsert_select_pv(
    db: AsyncSession, task_id: UUID, pd: PropertyDefinition,
    option_id: UUID | None, existing_pvs: dict[UUID, PropertyValue],
) -> None:
    """Upsert or mark-delete a SELECT PropertyValue using pre-loaded cache."""
    pv = existing_pvs.get(pd.id)
    if option_id:
        if pv:
            pv.value_option_id = option_id
        else:
            db.add(PropertyValue(task_id=task_id, property_id=pd.id, value_option_id=option_id))
    # Note: don't delete on None for sync — column is the source of truth


def _upsert_date_pv(
    db: AsyncSession, task_id: UUID, pd: PropertyDefinition,
    date_value, existing_pvs: dict[UUID, PropertyValue],
) -> None:
    """Upsert a DATE PropertyValue using pre-loaded cache."""
    pv = existing_pvs.get(pd.id)
    if date_value:
        if pv:
            pv.value_date = date_value
        else:
            db.add(PropertyValue(task_id=task_id, property_id=pd.id, value_date=date_value))


def _upsert_person_pv(
    db: AsyncSession, task_id: UUID, pd: PropertyDefinition,
    user_id: UUID | None, existing_pvs: dict[UUID, PropertyValue],
) -> None:
    """Upsert a PERSON PropertyValue using pre-loaded cache."""
    pv = existing_pvs.get(pd.id)
    if user_id:
        if pv:
            pv.value_user_id = user_id
        else:
            db.add(PropertyValue(task_id=task_id, property_id=pd.id, value_user_id=user_id))
