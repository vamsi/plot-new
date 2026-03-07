"""
Property Endpoints
==================
CRUD for property definitions, select options, and property values.
"""

from datetime import date as date_type
from typing import List
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Path, status
from sqlalchemy import select, func, delete as sql_delete

from app.core.auth_context import AuthContext, require_auth
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.task import Task, TaskActivity
from app.models.enum import ActivityType
from app.models.plot import Plot
from app.endpoints.dependencies import (
    PlotDep,
    PlotWriteDep,
    PropertyDefDep,
    PropertyDefWriteDep,
    PropertyDefForTaskDep,
    SelectOptionDep,
    SelectOptionWriteDep,
    TaskWriteDep,
)
from app.schemas.property import (
    PropertyDefinitionResponse,
    PropertyDefinitionCreate,
    PropertyDefinitionUpdate,
    SelectOptionResponse,
    SelectOptionCreate,
    SelectOptionUpdate,
    PropertyValueSet,
    PropertyValueResponse,
    MultiSelectValueSet,
    MultiSelectValueResponse,
    PropertyReorderItem,
)

router = APIRouter()
PROPERTY_VALUE_FIELDS = (
    "value_text",
    "value_number",
    "value_date",
    "value_bool",
    "value_option_id",
    "value_user_id",
)


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def option_to_response(opt: SelectOption) -> SelectOptionResponse:
    return SelectOptionResponse(
        id=opt.id,
        property_id=opt.property_id,
        value=opt.value,
        label=opt.label,
        color=opt.color,
        icon=opt.icon,
        description=opt.description,
        order=opt.order,
        is_default=opt.is_default or False,
        meta=opt.meta or {},
        created_at=opt.created_at,
        updated_at=opt.updated_at,
    )


def propval_to_response(pv: PropertyValue, option: SelectOption | None = None) -> PropertyValueResponse:
    return PropertyValueResponse(
        id=pv.id,
        property_id=pv.property_id,
        value_text=pv.value_text,
        value_number=float(pv.value_number) if pv.value_number is not None else None,
        value_date=str(pv.value_date) if pv.value_date else None,
        value_bool=pv.value_bool,
        value_option_id=pv.value_option_id,
        value_user_id=pv.value_user_id,
        option=option_to_response(option) if option else None,
        created_at=pv.created_at,
        updated_at=pv.updated_at,
    )


def propdef_to_response(pd: PropertyDefinition) -> PropertyDefinitionResponse:
    return PropertyDefinitionResponse(
        id=pd.id,
        plot_id=pd.plot_id,
        name=pd.name,
        slug=pd.slug,
        property_type=pd.property_type,
        icon=pd.icon,
        color=pd.color,
        is_required=pd.is_required or False,
        is_system=pd.is_system or False,
        system_key=pd.system_key,
        order=pd.order or 0,
        config=pd.config or {},
        options=[option_to_response(o) for o in (pd.options or [])],
        created_at=pd.created_at,
        updated_at=pd.updated_at,
    )


async def _property_display_value(db, pv: PropertyValue | None, prop_def: PropertyDefinition) -> str | None:
    """Return a human-readable display string for a property value."""
    if pv is None:
        return None
    if pv.value_option_id:
        result = await db.execute(
            select(SelectOption.label).where(SelectOption.id == pv.value_option_id)
        )
        label = result.scalar_one_or_none()
        return label or "Unknown"
    if pv.value_user_id is not None:
        from app.models.user.user import User
        result = await db.execute(
            select(User.full_name, User.email).where(User.id == pv.value_user_id)
        )
        row = result.one_or_none()
        if row:
            return row[0] or row[1]
        return "Unknown user"
    if pv.value_text is not None:
        return pv.value_text
    if pv.value_number is not None:
        return str(pv.value_number)
    if pv.value_date is not None:
        return str(pv.value_date)
    if pv.value_bool is not None:
        return "Yes" if pv.value_bool else "No"
    return None


def _property_value_state(pv: PropertyValue | None) -> dict[str, object | None]:
    return {
        field: getattr(pv, field) if pv else None
        for field in PROPERTY_VALUE_FIELDS
    }


def _dedupe_uuid_list(values: list[UUID]) -> list[UUID]:
    deduped: list[UUID] = []
    seen: set[UUID] = set()
    for value in values:
        if value in seen:
            continue
        seen.add(value)
        deduped.append(value)
    return deduped


async def _option_labels(db, option_ids: list[UUID]) -> list[str]:
    if not option_ids:
        return []
    result = await db.execute(
        select(SelectOption.label).where(SelectOption.id.in_(option_ids))
    )
    return [row[0] for row in result.all()]


# =============================================================================
# PROPERTY DEFINITIONS
# =============================================================================

@router.get("/plots/{plot_id}/properties", response_model=List[PropertyDefinitionResponse])
async def list_properties(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all property definitions for a plot."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .where(PropertyDefinition.plot_id == plot.id)
        .order_by(PropertyDefinition.order)
    )
    props = result.scalars().all()
    return [propdef_to_response(p) for p in props]


@router.post("/plots/{plot_id}/properties", response_model=PropertyDefinitionResponse, status_code=201)
async def create_property(
    data: PropertyDefinitionCreate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new property definition for a plot."""
    # Auto-assign order if not provided
    if data.order is None:
        result = await auth.db.execute(
            select(func.coalesce(func.max(PropertyDefinition.order), -1))
            .where(PropertyDefinition.plot_id == plot.id)
        )
        max_order = result.scalar_one()
        order = max_order + 1
    else:
        order = data.order

    prop_def = PropertyDefinition(
        plot_id=plot.id,
        name=data.name,
        slug=data.slug,
        property_type=data.property_type,
        icon=data.icon,
        color=data.color,
        is_required=data.is_required,
        is_system=False,
        order=order,
        config=data.config or {},
    )
    auth.db.add(prop_def)
    await auth.db.flush()

    # Create initial options if provided (only valid for select/multi_select types)
    if data.options:
        if data.property_type not in ('select', 'multi_select'):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Options can only be provided for select or multi_select properties",
            )
        for i, opt_data in enumerate(data.options):
            opt = SelectOption(
                property_id=prop_def.id,
                value=opt_data.value,
                label=opt_data.label,
                color=opt_data.color,
                icon=opt_data.icon,
                description=opt_data.description,
                order=opt_data.order if opt_data.order is not None else i,
                is_default=opt_data.is_default,
                meta=opt_data.meta or {},
            )
            auth.db.add(opt)

    await auth.db.commit()
    await auth.db.refresh(prop_def)
    return propdef_to_response(prop_def)


@router.get("/properties/{property_id}", response_model=PropertyDefinitionResponse)
async def get_property(prop_def: PropertyDefDep):
    """Get a property definition by ID."""
    return propdef_to_response(prop_def)


@router.patch("/properties/{property_id}", response_model=PropertyDefinitionResponse)
async def update_property(
    data: PropertyDefinitionUpdate,
    prop_def: PropertyDefWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a property definition."""
    update_data = data.model_dump(exclude_unset=True)

    # System properties cannot change slug or type
    if prop_def.is_system:
        update_data.pop("slug", None)

    # property_type should never be changed (not in schema, but guard for defense in depth)
    update_data.pop("property_type", None)

    for field, value in update_data.items():
        setattr(prop_def, field, value)

    await auth.db.commit()
    await auth.db.refresh(prop_def)
    return propdef_to_response(prop_def)


@router.delete("/properties/{property_id}", status_code=204)
async def delete_property(
    prop_def: PropertyDefWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a property definition (cannot delete system properties)."""
    if prop_def.is_system:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete system properties",
        )
    await auth.db.delete(prop_def)
    await auth.db.commit()


@router.put("/plots/{plot_id}/properties/reorder")
async def reorder_properties(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
    items: List[PropertyReorderItem] = Body(...),
):
    """Bulk reorder property definitions."""
    result = await auth.db.execute(
        select(PropertyDefinition).where(PropertyDefinition.plot_id == plot.id)
    )
    props = {p.id: p for p in result.scalars().all()}

    for item in items:
        prop = props.get(item.id)
        if prop:
            prop.order = item.order

    await auth.db.commit()
    return {"ok": True}


# =============================================================================
# SELECT OPTIONS
# =============================================================================

@router.post("/properties/{property_id}/options", response_model=SelectOptionResponse, status_code=201)
async def create_option(
    data: SelectOptionCreate,
    prop_def: PropertyDefWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new option for a select/multi_select property."""
    # Auto-assign order if not provided
    if data.order is None:
        result = await auth.db.execute(
            select(func.coalesce(func.max(SelectOption.order), -1))
            .where(SelectOption.property_id == prop_def.id)
        )
        max_order = result.scalar_one()
        order = max_order + 1
    else:
        order = data.order

    # Ensure slug uniqueness within the property — auto-suffix on collision
    base_value = data.value
    candidate = base_value
    suffix = 2
    while True:
        result = await auth.db.execute(
            select(SelectOption.id).where(
                SelectOption.property_id == prop_def.id,
                SelectOption.value == candidate,
            ).limit(1)
        )
        if result.scalar_one_or_none() is None:
            break
        candidate = f"{base_value}-{suffix}"
        suffix += 1

    opt = SelectOption(
        property_id=prop_def.id,
        value=candidate,
        label=data.label,
        color=data.color,
        icon=data.icon,
        description=data.description,
        order=order,
        is_default=data.is_default,
        meta=data.meta or {},
    )
    auth.db.add(opt)
    await auth.db.commit()
    await auth.db.refresh(opt)
    return option_to_response(opt)


@router.patch("/options/{option_id}", response_model=SelectOptionResponse)
async def update_option(
    data: SelectOptionUpdate,
    option: SelectOptionWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a select option."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(option, field, value)

    await auth.db.commit()
    await auth.db.refresh(option)
    return option_to_response(option)


@router.delete("/options/{option_id}", status_code=204)
async def delete_option(
    option: SelectOptionWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a select option."""
    await auth.db.delete(option)
    await auth.db.commit()


@router.put("/properties/{property_id}/options/reorder")
async def reorder_options(
    prop_def: PropertyDefWriteDep,
    auth: AuthContext = Depends(require_auth),
    items: List[PropertyReorderItem] = Body(...),
):
    """Bulk reorder options within a property."""
    result = await auth.db.execute(
        select(SelectOption).where(SelectOption.property_id == prop_def.id)
    )
    options = {o.id: o for o in result.scalars().all()}

    for item in items:
        opt = options.get(item.id)
        if opt:
            opt.order = item.order

    await auth.db.commit()
    return {"ok": True}


# =============================================================================
# PROPERTY VALUES (inline with tasks)
# =============================================================================

@router.put("/tasks/{task_id}/properties/{property_id}", response_model=PropertyValueResponse)
async def set_property_value(
    data: PropertyValueSet,
    task_and_prop: PropertyDefForTaskDep,
    auth: AuthContext = Depends(require_auth),
):
    """Set or update a property value for a task."""
    task, prop_def = task_and_prop

    # Parse value_date string → datetime.date for asyncpg
    fields = data.model_dump(exclude_unset=True)
    if "value_date" in fields and isinstance(fields["value_date"], str):
        fields["value_date"] = date_type.fromisoformat(fields["value_date"])

    # Upsert: find existing or create new
    result = await auth.db.execute(
        select(PropertyValue).where(
            PropertyValue.task_id == task.id,
            PropertyValue.property_id == prop_def.id,
        )
    )
    pv = result.scalar_one_or_none()
    original_state = _property_value_state(pv)

    # Capture old display value before mutation
    old_display = await _property_display_value(auth.db, pv, prop_def) if pv else None

    if pv:
        for field, value in fields.items():
            setattr(pv, field, value)
    else:
        pv = PropertyValue(
            task_id=task.id,
            property_id=prop_def.id,
            **fields,
        )
        auth.db.add(pv)

    # Flush so pv has its values set for display resolution
    await auth.db.flush()

    # Capture new display value
    new_display = await _property_display_value(auth.db, pv, prop_def)
    value_changed = original_state != _property_value_state(pv)

    # Dual-write: sync system properties to task columns (priority excluded — property-only)
    if value_changed and prop_def.system_key in ("status", "due_date", "assigned_to"):
        from app.services.system_properties import sync_property_to_task_column
        await sync_property_to_task_column(
            db=auth.db, task=task, prop_def=prop_def,
            value_data=fields,
        )

    # Log activity with old/new display values
    if value_changed:
        activity_old = {"property": prop_def.name, "display": old_display} if old_display else None
        activity_new: dict = {"property": prop_def.name, "property_id": str(prop_def.id), "display": new_display}
        auth.db.add(TaskActivity(
            task_id=task.id,
            user_id=auth.user_id,
            activity_type=ActivityType.UPDATED,
            description=f"Changed {prop_def.name}",
            old_value=activity_old,
            new_value=activity_new,
        ))

    await auth.db.commit()
    await auth.db.refresh(pv)

    # Load option if present
    option = None
    if pv.value_option_id:
        result = await auth.db.execute(
            select(SelectOption).where(SelectOption.id == pv.value_option_id)
        )
        option = result.scalar_one_or_none()

    return propval_to_response(pv, option)


@router.delete("/tasks/{task_id}/properties/{property_id}", status_code=204)
async def clear_property_value(
    task_and_prop: PropertyDefForTaskDep,
    auth: AuthContext = Depends(require_auth),
):
    """Clear a property value for a task."""
    task, prop_def = task_and_prop

    result = await auth.db.execute(
        select(PropertyValue).where(
            PropertyValue.task_id == task.id,
            PropertyValue.property_id == prop_def.id,
        )
    )
    pv = result.scalar_one_or_none()
    old_display = await _property_display_value(auth.db, pv, prop_def) if pv else None
    if pv:
        await auth.db.delete(pv)

    multi_result = await auth.db.execute(
        select(MultiSelectValue.option_id).where(
            MultiSelectValue.task_id == task.id,
            MultiSelectValue.property_id == prop_def.id,
        )
    )
    existing_option_ids = [row[0] for row in multi_result.all()]
    if old_display is None and existing_option_ids:
        labels = await _option_labels(auth.db, existing_option_ids)
        old_display = ", ".join(labels) if labels else None

    task_value_changed = False
    if prop_def.system_key == "status":
        task_value_changed = task.status != "todo"
    elif prop_def.system_key == "due_date":
        task_value_changed = task.due_date is not None
    elif prop_def.system_key == "assigned_to":
        task_value_changed = task.assigned_to_id is not None

    # Dual-write: if this is a system property, clear the task column
    if prop_def.system_key == "status":
        task.status = "todo"
    elif prop_def.system_key == "due_date":
        task.due_date = None
    elif prop_def.system_key == "assigned_to":
        task.assigned_to_id = None
    # Note: priority has no task column — clearing the PropertyValue is sufficient

    # Also clear any multi-select values for this property
    await auth.db.execute(
        sql_delete(MultiSelectValue).where(
            MultiSelectValue.task_id == task.id,
            MultiSelectValue.property_id == prop_def.id,
        )
    )

    value_changed = pv is not None or bool(existing_option_ids) or task_value_changed
    if value_changed:
        auth.db.add(TaskActivity(
            task_id=task.id,
            user_id=auth.user_id,
            activity_type=ActivityType.UPDATED,
            description=f"Cleared {prop_def.name}",
            old_value={"property": prop_def.name, "display": old_display} if old_display else {"property": prop_def.name},
        ))

    await auth.db.commit()


@router.put(
    "/tasks/{task_id}/properties/{property_id}/multi",
    response_model=MultiSelectValueResponse,
)
async def set_multi_select_values(
    data: MultiSelectValueSet,
    task_and_prop: PropertyDefForTaskDep,
    auth: AuthContext = Depends(require_auth),
):
    """Set multi-select values for a task property using the junction table."""
    task, prop_def = task_and_prop

    if prop_def.property_type != "multi_select":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This endpoint is only for multi_select properties",
        )

    option_ids = _dedupe_uuid_list(data.option_ids)
    existing_result = await auth.db.execute(
        select(MultiSelectValue.option_id).where(
            MultiSelectValue.task_id == task.id,
            MultiSelectValue.property_id == prop_def.id,
        )
    )
    existing_option_ids = [row[0] for row in existing_result.all()]
    value_changed = set(existing_option_ids) != set(option_ids)

    if value_changed:
        # Delete existing multi-select values for this task+property
        await auth.db.execute(
            sql_delete(MultiSelectValue).where(
                MultiSelectValue.task_id == task.id,
                MultiSelectValue.property_id == prop_def.id,
            )
        )

        # Insert new rows
        for opt_id in option_ids:
            msv = MultiSelectValue(
                task_id=task.id,
                property_id=prop_def.id,
                option_id=opt_id,
            )
            auth.db.add(msv)

    # Load option labels for activity log
    old_labels = await _option_labels(auth.db, existing_option_ids) if value_changed else []
    new_labels = await _option_labels(auth.db, option_ids)

    if value_changed:
        auth.db.add(TaskActivity(
            task_id=task.id,
            user_id=auth.user_id,
            activity_type=ActivityType.UPDATED,
            description=f"Changed {prop_def.name}",
            old_value={"property": prop_def.name, "display": ", ".join(old_labels) if old_labels else None} if old_labels else None,
            new_value={"property": prop_def.name, "display": ", ".join(new_labels) if new_labels else None},
        ))

    await auth.db.commit()

    # Load the options for response
    result = await auth.db.execute(
        select(SelectOption).where(
            SelectOption.id.in_(option_ids)
        )
    )
    options = result.scalars().all()

    return MultiSelectValueResponse(
        property_id=prop_def.id,
        option_ids=option_ids,
        options=[option_to_response(o) for o in options],
    )
