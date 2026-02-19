"""
Plot Endpoints
==============
All plot operations. Plot-first architecture.
"""

import base64
import json
import secrets
import uuid
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy import func, select, or_, tuple_
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.plot import Plot
from app.models.phase import Phase
from app.models.plot_share import PlotShare
from app.models.plot_collaborator import PlotCollaborator
from app.models.task import Task
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.enum import PropertyType
from app.endpoints.dependencies import PlotDep, PlotWriteDep, _plot_access_filter
from app.services.sample_tasks import generate_sample_tasks
from app.services.title_generator import generate_plot_title, generate_plot_description
from app.schemas import (
    PlotCreate,
    PlotUpdate,
    PlotResponse,
    PlotListResponse,
    PlotGenerateRequest,
)
from app.schemas.phase import PhaseResponse
from app.schemas.public import PlotShareCreate, PlotShareResponse, PlotShareUpdate
from app.endpoints.phases import phase_to_response
from app.endpoints.properties import propdef_to_response
from app.services.events import emit_event
from app.services.cache import cache

router = APIRouter()


# =============================================================================
# ENDPOINTS
# =============================================================================

def _encode_cursor(updated_at: datetime, id: UUID) -> str:
    """Encode a cursor from (updated_at, id) for stable pagination."""
    payload = {"updated_at": updated_at.isoformat(), "id": str(id)}
    return base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()


def _decode_cursor(cursor: str) -> Optional[tuple]:
    """Decode a cursor into (updated_at, id). Returns None on invalid cursor."""
    try:
        payload = json.loads(base64.urlsafe_b64decode(cursor))
        return (datetime.fromisoformat(payload["updated_at"]), UUID(payload["id"]))
    except (json.JSONDecodeError, KeyError, ValueError, TypeError):
        return None


@router.get("/plots")
async def list_plots(
    auth: AuthContext = Depends(require_auth),
    search: Optional[str] = Query(None),
    is_template: Optional[bool] = Query(None),
    is_favorite: Optional[bool] = Query(None),
    lifecycle: Optional[str] = Query(None),
    cursor: Optional[str] = Query(None, description="Cursor for stable pagination (base64-encoded)"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List all plots the user has access to (owned + collaborated + space).
    Supports both offset-based and cursor-based pagination.
    When `cursor` is provided, offset is ignored and stable pagination is used.
    """
    # Check cache for unfiltered, non-search queries
    cache_key = None
    if not search and not is_favorite and not cursor:
        cache_key = f"plots:user:{auth.user_id}:list:{is_template}:{lifecycle}:{limit}:{offset}"
        cached = cache.get_json(cache_key)
        if cached is not None:
            return cached

    base_filters = [
        Plot.status != "generating",
        *_plot_access_filter(auth.user_id),
    ]

    if lifecycle:
        base_filters.append(Plot.lifecycle == lifecycle)

    if search:
        base_filters.append(
            or_(
                Plot.name.ilike(f"%{search}%"),
                Plot.description.ilike(f"%{search}%"),
            )
        )

    if is_template is not None:
        base_filters.append(Plot.is_template == is_template)

    if is_favorite is not None:
        base_filters.append(Plot.is_favorite == is_favorite)

    # Get total count
    count_result = await auth.db.execute(
        select(func.count(Plot.id)).where(*base_filters)
    )
    total = count_result.scalar_one()

    # Build paginated query (ordered by updated_at DESC, id DESC for stability)
    query = (
        select(Plot)
        .where(*base_filters)
        .order_by(Plot.updated_at.desc(), Plot.id.desc())
        .limit(limit)
    )

    # Cursor-based pagination: keyset condition
    if cursor:
        decoded = _decode_cursor(cursor)
        if decoded:
            cursor_ts, cursor_id = decoded
            query = query.where(
                tuple_(Plot.updated_at, Plot.id) < tuple_(cursor_ts, cursor_id)
            )
    else:
        query = query.offset(offset)

    result = await auth.db.execute(query)
    plots = result.scalars().all()

    # Build next_cursor from last item
    next_cursor = None
    if plots and len(plots) == limit:
        last = plots[-1]
        next_cursor = _encode_cursor(last.updated_at, last.id)

    response = {
        "items": [plot_to_list_response(p).model_dump(mode='json') for p in plots],
        "total": total,
        "limit": limit,
        "offset": offset,
        "next_cursor": next_cursor,
    }

    # Cache for 30 seconds (only offset-based)
    if cache_key:
        cache.set_json(cache_key, response, ttl=30)

    return response


@router.get("/plots/shared")
async def list_shared_plots(
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List plots shared with the current user (where they're a collaborator, not the creator).
    """
    base_filters = [
        PlotCollaborator.user_id == auth.user_id,
        Plot.status != "generating",
    ]

    # Get total count
    count_result = await auth.db.execute(
        select(func.count(Plot.id))
        .join(PlotCollaborator, PlotCollaborator.plot_id == Plot.id)
        .where(*base_filters)
    )
    total = count_result.scalar_one()

    # Get paginated results with creator eager-loaded
    query = (
        select(Plot, PlotCollaborator.role)
        .join(PlotCollaborator, PlotCollaborator.plot_id == Plot.id)
        .options(selectinload(Plot.created_by))
        .where(*base_filters)
        .order_by(Plot.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    result = await auth.db.execute(query)
    rows = result.all()

    items = []
    for plot, collab_role in rows:
        resp = plot_to_list_response(plot)
        if plot.created_by:
            resp.created_by_name = plot.created_by.full_name or plot.created_by.username or plot.created_by.email
            resp.created_by_avatar_url = plot.created_by.avatar_url
        resp.collaborator_role = collab_role
        items.append(resp.model_dump(mode='json'))

    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.post("/plots", response_model=PlotResponse, status_code=201)
async def create_plot(
    data: PlotCreate,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new plot."""
    plot = Plot(
        name=data.name,
        slug=str(uuid.uuid4()),
        description=data.description,
        goal=data.goal,
        intent=data.intent,
        total_budget=data.total_budget,
        currency=data.currency or "USD",
        start_date=data.start_date,
        end_date=data.end_date,
        is_public=data.is_public or False,
        is_template=data.is_template or False,
        created_by_id=auth.user_id,
    )
    auth.db.add(plot)
    await auth.db.flush()
    cache.invalidate(f"plots:user:{auth.user_id}:*")

    # Auto-create Phase system property definition
    phase_prop = PropertyDefinition(
        plot_id=plot.id,
        name="Phase",
        slug="phase",
        property_type=PropertyType.SELECT,
        is_system=True,
        system_key="phase",
        order=0,
    )
    auth.db.add(phase_prop)

    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


@router.post("/plots/generate", response_model=PlotResponse, status_code=201)
async def generate_plot(
    data: PlotGenerateRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Generate a plot from a goal description with auto-generated tasks."""
    # Generate creative title and description from the goal
    name = generate_plot_title(data.goal)
    description = generate_plot_description(data.goal)

    plot = Plot(
        name=name,
        slug=str(uuid.uuid4()),
        description=description,
        goal=data.goal,
        total_budget=data.budget,
        currency=data.currency or "USD",
        is_public=False,
        is_template=False,
        created_by_id=auth.user_id,
    )
    auth.db.add(plot)
    await auth.db.flush()

    # Create phase rows
    phase_defs = [
        ("Planning", "planning", "#3B82F6", 0),
        ("Preparation", "preparation", "#8B5CF6", 1),
        ("Execution", "execution", "#EC4899", 2),
        ("Review", "review", "#14B8A6", 3),
    ]
    phases_to_add = []
    for pname, pslug, pcolor, porder in phase_defs:
        phase = Phase(
            name=pname, slug=pslug, color=pcolor, order=porder,
            plot_id=plot.id, created_by_id=auth.user_id,
        )
        auth.db.add(phase)
        phases_to_add.append(phase)

    await auth.db.flush()
    slug_to_phase_id = {p.slug: p.id for p in phases_to_add}

    # Dual-write: create Phase PropertyDefinition + SelectOptions
    phase_prop = PropertyDefinition(
        plot_id=plot.id,
        name="Phase",
        slug="phase",
        property_type=PropertyType.SELECT,
        is_system=True,
        system_key="phase",
        order=0,
    )
    auth.db.add(phase_prop)
    await auth.db.flush()

    for pname, pslug, pcolor, porder in phase_defs:
        opt = SelectOption(
            id=slug_to_phase_id[pslug],  # Reuse phase UUID
            property_id=phase_prop.id,
            value=pslug,
            label=pname,
            color=pcolor,
            order=porder,
        )
        auth.db.add(opt)

    await auth.db.flush()

    # Generate sample tasks based on the goal
    sample_tasks = generate_sample_tasks(data.goal, plot.id, auth.user_id, slug_to_phase_id)
    for task_data in sample_tasks:
        task = Task(**task_data)
        auth.db.add(task)

    # Update plot task counts
    plot.total_tasks = len(sample_tasks)
    plot.completed_tasks = 0

    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


@router.get("/plots/{plot_id}", response_model=PlotResponse)
async def get_plot(plot: PlotDep):
    """Get a plot by ID."""
    return plot_to_response(plot)


@router.get("/plots/{plot_id}/status")
async def get_plot_status(plot: PlotDep):
    """Lightweight status check for a plot (used during generation polling)."""
    return {"id": str(plot.id), "status": plot.status or "active", "name": plot.name}


@router.patch("/plots/{plot_id}", response_model=PlotResponse)
async def update_plot(
    data: PlotUpdate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a plot."""
    cache.invalidate(f"plots:user:{auth.user_id}:*")
    update_data = data.model_dump(exclude_unset=True)

    # Handle phases separately — sync Phase rows AND property system (dual-write)
    if "phases" in update_data:
        phases_input = update_data.pop("phases")
        if phases_input is not None:
            from sqlalchemy import select as sa_select
            result = await auth.db.execute(
                sa_select(Phase).where(Phase.plot_id == plot.id)
            )
            existing_phases = {p.slug: p for p in result.scalars().all()}

            incoming_slugs = set()
            for i, pc in enumerate(phases_input):
                slug = pc["slug"]
                incoming_slugs.add(slug)
                if slug in existing_phases:
                    p = existing_phases[slug]
                    p.name = pc.get("name", p.name)
                    p.color = pc.get("color", p.color)
                    p.order = i
                    p.description = pc.get("description", p.description)
                    p.weeks_label = pc.get("weeks_label", p.weeks_label)
                else:
                    new_phase = Phase(
                        name=pc["name"], slug=slug, color=pc.get("color"),
                        order=i, description=pc.get("description"),
                        weeks_label=pc.get("weeks_label"),
                        plot_id=plot.id, created_by_id=auth.user_id,
                    )
                    auth.db.add(new_phase)

            for slug, p in existing_phases.items():
                if slug not in incoming_slugs:
                    await auth.db.delete(p)

            # Dual-write: sync SelectOptions under Phase PropertyDefinition
            await auth.db.flush()
            result = await auth.db.execute(
                sa_select(PropertyDefinition).where(
                    PropertyDefinition.plot_id == plot.id,
                    PropertyDefinition.system_key == "phase",
                )
            )
            phase_prop = result.scalar_one_or_none()
            if phase_prop:
                result = await auth.db.execute(
                    sa_select(SelectOption).where(SelectOption.property_id == phase_prop.id)
                )
                existing_options = {o.value: o for o in result.scalars().all()}

                incoming_values = set()
                for i, pc in enumerate(phases_input):
                    slug = pc["slug"]
                    incoming_values.add(slug)
                    if slug in existing_options:
                        o = existing_options[slug]
                        o.label = pc.get("name", o.label)
                        o.color = pc.get("color", o.color)
                        o.order = i
                        o.description = pc.get("description", o.description)
                    else:
                        new_opt = SelectOption(
                            property_id=phase_prop.id,
                            value=slug,
                            label=pc["name"],
                            color=pc.get("color"),
                            order=i,
                            description=pc.get("description"),
                        )
                        auth.db.add(new_opt)

                for val, o in existing_options.items():
                    if val not in incoming_values:
                        await auth.db.delete(o)

    for field, value in update_data.items():
        setattr(plot, field, value)

    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)

    # Emit domain event
    await emit_event(
        db=auth.db, event_type="plot.updated", plot_id=plot.id,
        user_id=auth.user_id,
        payload={"plot": {"id": str(plot.id), "name": plot.name},
                 "changed_fields": list(data.model_dump(exclude_unset=True).keys())},
    )

    return plot_to_response(plot)


@router.delete("/plots/{plot_id}", status_code=204)
async def delete_plot(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a plot."""
    cache.invalidate(f"plots:user:{auth.user_id}:*")
    await auth.db.delete(plot)
    await auth.db.commit()


@router.post("/plots/{plot_id}/duplicate", response_model=PlotResponse, status_code=201)
async def duplicate_plot(
    original: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
    new_name: Optional[str] = Query(None),
):
    """Duplicate a plot including phases and tasks."""
    name = new_name or f"{original.name} (Copy)"

    duplicate = Plot(
        name=name,
        slug=str(uuid.uuid4()),
        description=original.description,
        goal=original.goal,
        intent=original.intent,
        total_budget=original.total_budget,
        currency=original.currency,
        start_date=original.start_date,
        end_date=original.end_date,
        duration_days=original.duration_days,
        is_public=False,
        is_template=False,
        created_by_id=auth.user_id,
        forked_from_id=original.id,
        plot_score=original.plot_score,
        tags=original.tags,
        risks=original.risks,
        ai_insights=original.ai_insights,
        views=original.views,
        settings=original.settings,
        total_tasks=original.total_tasks or 0,
        completed_tasks=0,
    )
    auth.db.add(duplicate)
    await auth.db.flush()

    # Duplicate Phase rows, mapping old_id → new_id
    phase_id_map: dict = {}
    for orig_phase in original.phases:
        new_phase = Phase(
            name=orig_phase.name,
            slug=orig_phase.slug,
            color=orig_phase.color,
            order=orig_phase.order,
            description=orig_phase.description,
            phase_type=orig_phase.phase_type,
            weeks_label=orig_phase.weeks_label,
            icon=orig_phase.icon,
            plot_id=duplicate.id,
            created_by_id=auth.user_id,
        )
        auth.db.add(new_phase)
        await auth.db.flush()
        phase_id_map[orig_phase.id] = new_phase.id

    # Duplicate PropertyDefinitions + SelectOptions, mapping old_id → new_id
    propdef_id_map: dict = {}
    option_id_map: dict = {}
    for orig_pd in (original.property_definitions or []):
        new_pd = PropertyDefinition(
            plot_id=duplicate.id,
            name=orig_pd.name,
            slug=orig_pd.slug,
            property_type=orig_pd.property_type,
            icon=orig_pd.icon,
            color=orig_pd.color,
            is_required=orig_pd.is_required,
            is_system=orig_pd.is_system,
            system_key=orig_pd.system_key,
            order=orig_pd.order,
            config=orig_pd.config,
        )
        auth.db.add(new_pd)
        await auth.db.flush()
        propdef_id_map[orig_pd.id] = new_pd.id

        for orig_opt in (orig_pd.options or []):
            new_opt = SelectOption(
                property_id=new_pd.id,
                value=orig_opt.value,
                label=orig_opt.label,
                color=orig_opt.color,
                icon=orig_opt.icon,
                description=orig_opt.description,
                order=orig_opt.order,
                is_default=orig_opt.is_default,
                meta=orig_opt.meta,
            )
            auth.db.add(new_opt)
            await auth.db.flush()
            option_id_map[orig_opt.id] = new_opt.id

    # Duplicate Task rows with status reset
    result = await auth.db.execute(
        select(Task)
        .options(selectinload(Task.property_values))
        .where(Task.plot_id == original.id)
        .order_by(Task.phase_id, Task.order)
    )
    orig_tasks = result.scalars().all()

    for task in orig_tasks:
        new_phase_id = phase_id_map.get(task.phase_id) if task.phase_id else None
        new_task = Task(
            title=task.title,
            description=task.description,
            status="todo",
            priority=task.priority,
            phase_id=new_phase_id,
            order=task.order,
            start_day=task.start_day,
            end_day=task.end_day,
            due_date=task.due_date,
            budget=task.budget,
            tags=task.tags,
            ai_suggestions=task.ai_suggestions,
            plot_id=duplicate.id,
            created_by_id=auth.user_id,
        )
        auth.db.add(new_task)
        await auth.db.flush()

        # Duplicate property values
        for pv in (task.property_values or []):
            new_prop_id = propdef_id_map.get(pv.property_id)
            if not new_prop_id:
                continue
            new_option_id = option_id_map.get(pv.value_option_id) if pv.value_option_id else None
            new_pv = PropertyValue(
                task_id=new_task.id,
                property_id=new_prop_id,
                value_text=pv.value_text,
                value_number=pv.value_number,
                value_date=pv.value_date,
                value_bool=pv.value_bool,
                value_option_id=new_option_id,
                value_user_id=pv.value_user_id,
            )
            auth.db.add(new_pv)

    await auth.db.commit()
    duplicate = await _reload_plot(auth.db, duplicate.id)
    return plot_to_response(duplicate)


# =============================================================================
# LIFECYCLE ENDPOINTS
# =============================================================================

@router.post("/plots/{plot_id}/complete", response_model=PlotResponse)
async def complete_plot(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Mark a plot as completed."""
    plot.lifecycle = "completed"
    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


@router.post("/plots/{plot_id}/archive", response_model=PlotResponse)
async def archive_plot(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Archive a plot."""
    plot.lifecycle = "archived"
    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


@router.post("/plots/{plot_id}/activate", response_model=PlotResponse)
async def activate_plot(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Reactivate a plot (move back to active)."""
    plot.lifecycle = "active"
    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


# =============================================================================
# FAVORITE ENDPOINT
# =============================================================================

@router.post("/plots/{plot_id}/favorite", response_model=PlotResponse)
async def toggle_favorite(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Toggle the is_favorite flag on a plot."""
    plot.is_favorite = not plot.is_favorite
    await auth.db.commit()
    plot = await _reload_plot(auth.db, plot.id)
    return plot_to_response(plot)


# =============================================================================
# VIEWS ENDPOINT
# =============================================================================

@router.put("/plots/{plot_id}/views")
async def update_plot_views(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
    views: list = Body(...),
):
    """Update view configurations for a plot."""
    plot.views = views
    await auth.db.commit()
    return {"views": plot.views}


# =============================================================================
# SHARE MANAGEMENT ENDPOINTS
# =============================================================================

@router.post("/plots/{plot_id}/share", response_model=PlotShareResponse, status_code=201)
async def create_share(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
    data: Optional[PlotShareCreate] = None,
):
    """Create a public share link for a plot."""
    result = await auth.db.execute(
        select(PlotShare).where(
            PlotShare.plot_id == plot.id,
            PlotShare.is_active == True,
        )
    )
    existing_share = result.scalar_one_or_none()

    if existing_share:
        return _share_response(existing_share)

    allowed_views = (data.allowed_views if data and data.allowed_views else None) or []

    share = PlotShare(
        token=secrets.token_urlsafe(16),
        plot_id=plot.id,
        is_active=True,
        allowed_views=allowed_views,
        view_count=0,
        created_by_id=auth.user_id,
    )
    auth.db.add(share)
    await auth.db.commit()
    await auth.db.refresh(share)

    return _share_response(share)


@router.get("/plots/{plot_id}/share", response_model=Optional[PlotShareResponse])
async def get_share(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get the current share for a plot."""
    result = await auth.db.execute(
        select(PlotShare).where(
            PlotShare.plot_id == plot.id,
            PlotShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        return None

    return _share_response(share)


@router.patch("/plots/{plot_id}/share", response_model=PlotShareResponse)
async def update_share(
    data: PlotShareUpdate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update the share settings for a plot (e.g. allowed views)."""
    result = await auth.db.execute(
        select(PlotShare).where(
            PlotShare.plot_id == plot.id,
            PlotShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active share found for this plot",
        )

    if data.allowed_views is not None:
        share.allowed_views = data.allowed_views
    if data.is_listed is not None:
        share.is_listed = data.is_listed

    await auth.db.commit()
    await auth.db.refresh(share)
    return _share_response(share)


@router.delete("/plots/{plot_id}/share", status_code=204)
async def revoke_share(
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Revoke the public share link for a plot."""
    result = await auth.db.execute(
        select(PlotShare).where(
            PlotShare.plot_id == plot.id,
            PlotShare.is_active == True,
        )
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active share found for this plot",
        )

    share.is_active = False
    await auth.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def plot_to_list_response(plot: Plot) -> PlotListResponse:
    return PlotListResponse(
        id=plot.id,
        name=plot.name,
        slug=plot.slug,
        description=plot.description,
        intent=plot.intent,
        status=plot.status or "active",
        cover_image_url=plot.cover_image_url,
        icon=plot.icon,
        total_budget=plot.total_budget,
        plot_score=plot.plot_score,
        lifecycle=plot.lifecycle or "active",
        is_public=plot.is_public,
        is_favorite=plot.is_favorite or False,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=plot.completed_tasks or 0,
        created_by_id=plot.created_by_id,
        created_at=plot.created_at,
        updated_at=plot.updated_at,
    )


async def _reload_plot(db, plot_id: UUID) -> Plot:
    """Re-query a plot with all eagerly loaded relationships (phases, property_definitions, options)."""
    from app.models.property_value import PropertyValue
    result = await db.execute(
        select(Plot)
        .where(Plot.id == plot_id)
        .options(
            selectinload(Plot.phases),
            selectinload(Plot.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    return result.scalar_one()


def plot_to_response(plot: Plot) -> PlotResponse:
    return PlotResponse(
        id=plot.id,
        name=plot.name,
        slug=plot.slug,
        description=plot.description,
        goal=plot.goal,
        intent=plot.intent,
        status=plot.status or "active",
        cover_image_url=plot.cover_image_url,
        icon=plot.icon,
        total_budget=plot.total_budget,
        currency=plot.currency or "USD",
        start_date=plot.start_date,
        end_date=plot.end_date,
        duration_days=plot.duration_days,
        plot_score=plot.plot_score,
        ai_insights=plot.ai_insights or {},
        risks=[
            r if isinstance(r, dict) else {"level": "medium", "text": r}
            for r in (plot.risks or [])
        ],
        phases=[phase_to_response(p) for p in (plot.phases or [])],
        property_definitions=[propdef_to_response(pd) for pd in (plot.property_definitions or [])],
        lifecycle=plot.lifecycle or "active",
        is_public=plot.is_public or False,
        is_template=plot.is_template or False,
        is_favorite=plot.is_favorite or False,
        tags=plot.tags or [],
        views=plot.views,
        overview_blob=plot.overview_blob,
        overview_text=plot.overview_text,
        overview_html=plot.overview_html,
        settings=plot.settings,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=plot.completed_tasks or 0,
        forked_from_id=plot.forked_from_id,
        created_by_id=plot.created_by_id,
        created_at=plot.created_at,
        updated_at=plot.updated_at,
    )


def _share_response(share: PlotShare) -> PlotShareResponse:
    return PlotShareResponse(
        id=share.id,
        token=share.token,
        is_active=share.is_active,
        is_listed=share.is_listed,
        allowed_views=share.allowed_views or [],
        view_count=share.view_count,
        created_at=share.created_at,
        updated_at=share.updated_at,
    )
