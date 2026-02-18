"""
Property Endpoints
==================
CRUD for property definitions, select options, and property values.
"""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Path, status
from sqlalchemy import select, func

from app.core.auth_context import AuthContext, require_auth
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.task import Task
from app.models.plan import Plan
from app.endpoints.dependencies import (
    PlanDep,
    PlanWriteDep,
    PropertyDefDep,
    PropertyDefWriteDep,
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
    PropertyReorderItem,
)

router = APIRouter()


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


def propdef_to_response(pd: PropertyDefinition) -> PropertyDefinitionResponse:
    return PropertyDefinitionResponse(
        id=pd.id,
        plan_id=pd.plan_id,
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


# =============================================================================
# PROPERTY DEFINITIONS
# =============================================================================

@router.get("/plans/{plan_id}/properties", response_model=List[PropertyDefinitionResponse])
async def list_properties(
    plan: PlanDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all property definitions for a plan."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .where(PropertyDefinition.plan_id == plan.id)
        .order_by(PropertyDefinition.order)
    )
    props = result.scalars().all()
    return [propdef_to_response(p) for p in props]


@router.post("/plans/{plan_id}/properties", response_model=PropertyDefinitionResponse, status_code=201)
async def create_property(
    data: PropertyDefinitionCreate,
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new property definition for a plan."""
    # Auto-assign order if not provided
    if data.order is None:
        result = await auth.db.execute(
            select(func.coalesce(func.max(PropertyDefinition.order), -1))
            .where(PropertyDefinition.plan_id == plan.id)
        )
        max_order = result.scalar_one()
        order = max_order + 1
    else:
        order = data.order

    prop_def = PropertyDefinition(
        plan_id=plan.id,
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

    # Create initial options if provided (for select/multi_select types)
    if data.options:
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


@router.put("/plans/{plan_id}/properties/reorder")
async def reorder_properties(
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
    items: List[PropertyReorderItem] = Body(...),
):
    """Bulk reorder property definitions."""
    result = await auth.db.execute(
        select(PropertyDefinition).where(PropertyDefinition.plan_id == plan.id)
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

    opt = SelectOption(
        property_id=prop_def.id,
        value=data.value,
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
    task: TaskWriteDep,
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Set or update a property value for a task."""
    # Verify property belongs to the same plan
    result = await auth.db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.id == property_id,
            PropertyDefinition.plan_id == task.plan_id,
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found for this plan")

    # Upsert: find existing or create new
    result = await auth.db.execute(
        select(PropertyValue).where(
            PropertyValue.task_id == task.id,
            PropertyValue.property_id == property_id,
        )
    )
    pv = result.scalar_one_or_none()

    if pv:
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(pv, field, value)
    else:
        pv = PropertyValue(
            task_id=task.id,
            property_id=property_id,
            **data.model_dump(exclude_unset=True),
        )
        auth.db.add(pv)

    # Dual-write: if this is the "phase" system property, sync task.phase_id
    if prop_def.system_key == "phase" and data.value_option_id is not None:
        task.phase_id = data.value_option_id
    elif prop_def.system_key == "phase" and data.value_option_id is None:
        task.phase_id = None

    await auth.db.commit()
    await auth.db.refresh(pv)

    # Load option if present
    option = None
    if pv.value_option_id:
        result = await auth.db.execute(
            select(SelectOption).where(SelectOption.id == pv.value_option_id)
        )
        option = result.scalar_one_or_none()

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


@router.delete("/tasks/{task_id}/properties/{property_id}", status_code=204)
async def clear_property_value(
    task: TaskWriteDep,
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Clear a property value for a task."""
    result = await auth.db.execute(
        select(PropertyValue).where(
            PropertyValue.task_id == task.id,
            PropertyValue.property_id == property_id,
        )
    )
    pv = result.scalar_one_or_none()
    if pv:
        await auth.db.delete(pv)

    # Dual-write: check if this is the phase system property
    result = await auth.db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.id == property_id,
            PropertyDefinition.plan_id == task.plan_id,
        )
    )
    prop_def = result.scalar_one_or_none()
    if prop_def and prop_def.system_key == "phase":
        task.phase_id = None

    await auth.db.commit()
