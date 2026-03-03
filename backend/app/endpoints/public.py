"""
Public Share Endpoints
======================
Public endpoints for viewing shared plots. No authentication required.
Also includes fork (requires auth) and explore gallery (no auth).
"""

import uuid
from collections import defaultdict
from html import escape as html_escape
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status, Response
from fastapi.responses import HTMLResponse
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.config import settings
from app.core.auth_context import AuthContext, require_auth
from app.core.database import get_db
from app.models.plot import Plot
from app.endpoints.properties import propdef_to_response as _propdef_response
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.plot_share import PlotShare
from app.models.task import Task, TaskDependency
from app.models.artifact import Artifact
from app.endpoints.tasks import LAST_AI_MSG_SUBQUERY, build_dep_list
from app.schemas.public import (
    SharedPlotResponse,
    SharedTaskResponse,
    SharedArtifactResponse,
    SharedPlotWithTasksResponse,
    SharedGroupStats,
    ExplorePlotResponse,
)

router = APIRouter()


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def _normalize_risks(raw_risks: list | None) -> list[dict]:
    """Normalize risks to [{level, text}] format."""
    if not raw_risks:
        return []
    result = []
    for r in raw_risks:
        if isinstance(r, dict):
            result.append(r)
        else:
            result.append({"level": "medium", "text": str(r)})
    return result


def _shared_plot_response(plot: Plot, include_overview: bool = True) -> SharedPlotResponse:
    """Convert Plot to public response with outline data."""
    plot_settings = plot.settings or {}
    overview_enabled = bool(
        plot_settings.get("outline_notes_enabled") or plot_settings.get("overview_enabled")
    )

    # Creator name (requires joinedload on created_by)
    created_by_name = None
    if plot.created_by:
        created_by_name = plot.created_by.full_name or plot.created_by.email

    return SharedPlotResponse(
        id=plot.id,
        name=plot.name,
        slug=plot.slug,
        description=plot.description,
        cover_image_url=plot.cover_image_url,
        icon=plot.icon,
        start_date=plot.start_date,
        end_date=plot.end_date,
        duration_days=plot.duration_days,
        primary_property_id=plot.primary_property_id,
        property_definitions=[_propdef_response(pd) for pd in (plot.property_definitions or [])],
        is_public=plot.is_public or False,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=plot.completed_tasks or 0,
        overview_html=plot.overview_html if overview_enabled and include_overview else None,
        overview_enabled=overview_enabled and include_overview,
        created_at=plot.created_at,
        updated_at=plot.updated_at,
        # Showcase fields
        plot_score=plot.plot_score,
        intent=plot.intent,
        tags=plot.tags or [],
        risks=_normalize_risks(plot.risks),
        ai_insights=plot.ai_insights,
        goal=plot.goal,
        created_by_name=created_by_name,
        executive_summary=plot.executive_summary,
    )


from app.services.system_properties import extract_priority as _extract_priority
from app.endpoints.tasks import build_properties_dict


# Eager-load options for public task queries (property_values + multi_select_values + deps)
_PUBLIC_TASK_OPTIONS = (
    selectinload(Task.property_values).selectinload(PropertyValue.option),
    selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
    selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
    selectinload(Task.blocked_by_links).selectinload(TaskDependency.depends_on_ref),
    selectinload(Task.blocking_links).selectinload(TaskDependency.task_ref),
)


def _shared_task_response(task: Task, last_ai_message: str | None = None) -> SharedTaskResponse:
    """Convert Task to public response - excludes ai_suggestions."""
    return SharedTaskResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=_extract_priority(task),
        order=task.order,
        start_date=task.start_date,
        due_date=task.due_date,
        plot_id=task.plot_id,
        parent_task_id=task.parent_task_id,
        last_ai_message=last_ai_message,
        properties=build_properties_dict(task),
        blocked_by=build_dep_list(task.blocked_by_links, "depends_on_ref"),
        blocking=build_dep_list(task.blocking_links, "task_ref"),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def _shared_artifact_response(artifact: Artifact) -> SharedArtifactResponse:
    """Convert Artifact to public response - excludes created_by_id."""
    artifact_type = artifact.artifact_type
    artifact_type_key = artifact.artifact_type_key
    if artifact_type_key is None:
        artifact_type_key = artifact_type.value if hasattr(artifact_type, "value") else str(artifact_type)

    return SharedArtifactResponse(
        id=artifact.id,
        title=artifact.title,
        description=artifact.description,
        artifact_type=artifact_type,
        artifact_type_key=artifact_type_key,
        content=artifact.content,
        preview_content=artifact.preview_content,
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        task_id=artifact.task_id,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


async def _compute_group_stats(db, plot: Plot, tasks: list) -> list:
    """Compute per-group statistics using the primary grouping property."""
    if not plot.primary_property_id:
        return []

    task_ids = [t.id for t in tasks]
    if not task_ids:
        return []

    # Load property values for the primary grouping property
    pv_result = await db.execute(
        select(PropertyValue).where(
            PropertyValue.property_id == plot.primary_property_id,
            PropertyValue.task_id.in_(task_ids),
        )
    )
    pvs = pv_result.scalars().all()

    # Build task_id → option_id mapping
    task_option_map = {pv.task_id: pv.value_option_id for pv in pvs if pv.value_option_id}

    # Compute stats per option
    stats_map: dict[str, dict] = defaultdict(lambda: {"total": 0, "done": 0})
    for task in tasks:
        opt_id = task_option_map.get(task.id)
        if opt_id:
            stats_map[str(opt_id)]["total"] += 1
            if task.status == "done":
                stats_map[str(opt_id)]["done"] += 1

    return [
        SharedGroupStats(
            group_id=gid,
            total_tasks=s["total"],
            completed_tasks=s["done"],
        )
        for gid, s in stats_map.items()
    ]


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/share/{token}", response_model=SharedPlotWithTasksResponse)
async def get_shared_plot(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get a shared plot by token.

    This endpoint is public - no authentication required.
    Returns the plot with its tasks (no threads or AI data).
    """
    # Find the share by token
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get the plot with creator info for showcase
    result = await db.execute(
        select(Plot)
        .options(joinedload(Plot.created_by))
        .where(Plot.id == share.plot_id)
    )
    plot = result.scalar_one_or_none()

    if not plot or plot.status in ("generating", "failed"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get tasks for the plot (exclude trashed) with last AI message
    result = await db.execute(
        select(Task, LAST_AI_MSG_SUBQUERY)
        .options(*_PUBLIC_TASK_OPTIONS)
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
        .order_by(Task.order)
    )
    task_rows = result.all()
    tasks = [row[0] for row in task_rows]

    # Increment view count
    await db.execute(
        update(PlotShare)
        .where(PlotShare.id == share.id)
        .values(view_count=PlotShare.view_count + 1)
    )
    await db.commit()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    # Resolve shared views: if allowed_views is empty, share all plot views
    all_views = plot.views or []
    allowed_ids = share.allowed_views or []
    if allowed_ids:
        shared_views = [v for v in all_views if v.get("id") in allowed_ids]
    else:
        shared_views = all_views

    # Overview is included when: allowed_views is empty (all) OR "__overview__" is in allowed_views
    include_overview = not allowed_ids or "__overview__" in allowed_ids

    # Compute per-group statistics from property values
    group_stats = await _compute_group_stats(db, plot, tasks)

    return SharedPlotWithTasksResponse(
        plot=_shared_plot_response(plot, include_overview=include_overview),
        tasks=[_shared_task_response(t, last_ai_message=msg) for t, msg in task_rows],
        views=shared_views,
        group_stats=group_stats,
    )


@router.get("/share/{token}/artifacts", response_model=List[SharedArtifactResponse])
async def get_shared_artifacts(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get all artifacts for a shared plot.

    This endpoint is public - no authentication required.
    Returns artifacts for all tasks in the plot.
    """
    # Find the share by token
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get artifacts for all tasks in the plot (exclude trashed tasks)
    result = await db.execute(
        select(Artifact)
        .join(Task, Artifact.task_id == Task.id)
        .where(Task.plot_id == share.plot_id, Task.trashed_at.is_(None))
        .order_by(Artifact.created_at)
    )
    artifacts = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_artifact_response(a) for a in artifacts]


@router.get("/share/{token}/tasks/{task_id}/artifacts", response_model=List[SharedArtifactResponse])
async def get_shared_task_artifacts(
    token: str,
    task_id: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get artifacts for a specific task in a shared plot.

    This endpoint is public - no authentication required.
    """
    # Find the share by token
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Verify the task belongs to the shared plot and is not trashed
    result = await db.execute(
        select(Task)
        .options(*_PUBLIC_TASK_OPTIONS)
        .where(Task.id == task_id, Task.plot_id == share.plot_id, Task.trashed_at.is_(None))
    )
    task = result.scalar_one_or_none()

    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found"
        )

    # Get artifacts for the task
    result = await db.execute(
        select(Artifact)
        .where(Artifact.task_id == task_id)
        .order_by(Artifact.created_at)
    )
    artifacts = result.scalars().all()

    # Set caching headers
    response.headers["Cache-Control"] = "public, max-age=60"

    return [_shared_artifact_response(a) for a in artifacts]


@router.get("/share/{token}/brief")
async def get_shared_plot_brief(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Get full Plan Brief data: plot + tasks + artifacts in a single call.

    This endpoint is public - no authentication required.
    Optimized for the Plan Brief page to avoid multiple API calls.
    """
    # Find the share by token
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()

    if not share:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get the plot with creator info
    result = await db.execute(
        select(Plot)
        .options(joinedload(Plot.created_by))
        .where(Plot.id == share.plot_id)
    )
    plot = result.scalar_one_or_none()

    if not plot or plot.status in ("generating", "failed"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share not found"
        )

    # Get tasks (exclude trashed) with last AI message
    result = await db.execute(
        select(Task, LAST_AI_MSG_SUBQUERY)
        .options(*_PUBLIC_TASK_OPTIONS)
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
        .order_by(Task.order)
    )
    task_rows = result.all()
    tasks = [row[0] for row in task_rows]

    # Get artifacts for all tasks
    result = await db.execute(
        select(Artifact)
        .join(Task, Artifact.task_id == Task.id)
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
        .order_by(Artifact.created_at)
    )
    artifacts = result.scalars().all()

    # Increment view count
    await db.execute(
        update(PlotShare)
        .where(PlotShare.id == share.id)
        .values(view_count=PlotShare.view_count + 1)
    )
    await db.commit()

    # Compute per-group statistics
    group_stats = await _compute_group_stats(db, plot, tasks)

    response.headers["Cache-Control"] = "public, max-age=60"

    return {
        "plot": _shared_plot_response(plot).model_dump(mode="json"),
        "tasks": [_shared_task_response(t, last_ai_message=msg).model_dump(mode="json") for t, msg in task_rows],
        "artifacts": [_shared_artifact_response(a).model_dump(mode="json") for a in artifacts],
        "group_stats": [gs.model_dump(mode="json") for gs in group_stats],
    }


@router.get("/share/{token}/meta")
async def get_shared_plot_meta(
    token: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Lightweight metadata for OG tags and social sharing previews.
    Heavily cached (5 min). No auth required.
    """
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")

    result = await db.execute(select(Plot).where(Plot.id == share.plot_id))
    plot = result.scalar_one_or_none()
    if not plot or plot.status in ("generating", "failed"):
        raise HTTPException(status_code=404, detail="Share not found")

    response.headers["Cache-Control"] = "public, max-age=300"

    return {
        "title": plot.name,
        "description": plot.description or "",
        "score": plot.plot_score,
        "total_tasks": plot.total_tasks or 0,
        "completed_tasks": plot.completed_tasks or 0,
        "duration_days": plot.duration_days,
        "cover_image_url": plot.cover_image_url,
        "intent": plot.intent,
    }


@router.get("/share/{token}/og", response_class=HTMLResponse)
async def get_shared_plot_og_page(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Serve HTML with OG meta tags for social crawlers.
    Human browsers get redirected to the SPA via meta refresh.
    Crawlers (Facebook, Twitter, Slack, LinkedIn, Discord) consume the OG tags.
    """
    result = await db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")

    result = await db.execute(select(Plot).where(Plot.id == share.plot_id))
    plot = result.scalar_one_or_none()
    if not plot or plot.status in ("generating", "failed"):
        raise HTTPException(status_code=404, detail="Share not found")

    frontend_url = settings.FRONTEND_URL.rstrip("/")
    share_url = f"{frontend_url}/brief/{token}"
    og_image = plot.cover_image_url or f"{frontend_url}/og-default.png"

    # Build description with stats
    desc = plot.description or ""
    stats_parts = [f"{plot.total_tasks or 0} tasks"]
    if plot.duration_days:
        stats_parts.append(f"{plot.duration_days} days")
    stats = " · ".join(stats_parts)
    truncated = desc[:150] + ("..." if len(desc) > 150 else "")
    og_description = f"{truncated} — {stats}" if truncated else stats

    title_escaped = html_escape(plot.name, quote=True)
    desc_escaped = html_escape(og_description, quote=True)

    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{title_escaped} | Plot</title>
    <meta property="og:title" content="{title_escaped}" />
    <meta property="og:description" content="{desc_escaped}" />
    <meta property="og:image" content="{html_escape(og_image, quote=True)}" />
    <meta property="og:url" content="{html_escape(share_url, quote=True)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Plot — AI Planner" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{title_escaped}" />
    <meta name="twitter:description" content="{desc_escaped}" />
    <meta name="twitter:image" content="{html_escape(og_image, quote=True)}" />
    <meta http-equiv="refresh" content="0;url={html_escape(share_url, quote=True)}" />
</head>
<body>
    <p>Redirecting to <a href="{html_escape(share_url, quote=True)}">{title_escaped}</a>...</p>
</body>
</html>"""
    return HTMLResponse(
        content=html_content,
        headers={"Cache-Control": "public, max-age=300"},
    )


# =============================================================================
# FORK ENDPOINT (requires auth)
# =============================================================================

@router.post("/fork/{token}")
async def fork_shared_plot(
    token: str,
    auth: AuthContext = Depends(require_auth),
):
    """
    Fork a shared plot into the authenticated user's account.
    Creates a full copy with phases and tasks (statuses reset to todo).
    """
    # Validate share
    result = await auth.db.execute(
        select(PlotShare)
        .where(PlotShare.token == token, PlotShare.is_active == True)
    )
    share = result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")

    # Load plot with property definitions
    result = await auth.db.execute(
        select(Plot)
        .options(selectinload(Plot.property_definitions))
        .where(Plot.id == share.plot_id)
    )
    plot = result.scalar_one_or_none()
    if not plot or plot.status in ("generating", "failed"):
        raise HTTPException(status_code=404, detail="Share not found")

    # Load tasks (exclude trashed)
    result = await auth.db.execute(
        select(Task)
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
        .order_by(Task.order)
    )
    tasks = result.scalars().all()

    # Load property values for all tasks
    task_ids = [t.id for t in tasks]
    pv_result = await auth.db.execute(
        select(PropertyValue).where(PropertyValue.task_id.in_(task_ids))
    ) if task_ids else None
    all_pvs = pv_result.scalars().all() if pv_result else []

    # Load select options for property definitions
    from app.models.select_option import SelectOption
    pd_ids = [pd.id for pd in (plot.property_definitions or [])]
    opt_result = await auth.db.execute(
        select(SelectOption).where(SelectOption.property_id.in_(pd_ids))
    ) if pd_ids else None
    all_options = opt_result.scalars().all() if opt_result else []

    # Create forked plot
    from app.services.key_generator import generate_plot_key, next_task_sequence
    key = await generate_plot_key(auth.db, plot.name)
    forked = Plot(
        name=plot.name,
        slug=str(uuid.uuid4()),
        key=key,
        description=plot.description,
        goal=plot.goal,
        intent=plot.intent,
        start_date=plot.start_date,
        end_date=plot.end_date,
        duration_days=plot.duration_days,
        is_public=False,
        is_template=False,
        created_by_id=auth.user_id,
        forked_from_id=plot.id,
        plot_score=plot.plot_score,
        tags=plot.tags,
        risks=plot.risks,
        ai_insights=plot.ai_insights,
        views=plot.views,
        settings=plot.settings,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=0,
    )
    auth.db.add(forked)
    await auth.db.flush()

    # Duplicate property definitions + options, mapping old_id → new_id
    prop_id_map: dict[uuid.UUID, uuid.UUID] = {}
    option_id_map: dict[uuid.UUID, uuid.UUID] = {}
    for orig_pd in (plot.property_definitions or []):
        new_pd = PropertyDefinition(
            plot_id=forked.id,
            name=orig_pd.name,
            slug=orig_pd.slug,
            property_type=orig_pd.property_type,
            is_system=orig_pd.is_system,
            system_key=orig_pd.system_key,
            order=orig_pd.order,
        )
        auth.db.add(new_pd)
        await auth.db.flush()
        prop_id_map[orig_pd.id] = new_pd.id

        # Duplicate select options for this property
        for orig_opt in [o for o in all_options if o.property_id == orig_pd.id]:
            new_opt = SelectOption(
                property_id=new_pd.id,
                value=orig_opt.value,
                label=orig_opt.label,
                color=orig_opt.color,
                description=orig_opt.description,
                order=orig_opt.order,
            )
            auth.db.add(new_opt)
            await auth.db.flush()
            option_id_map[orig_opt.id] = new_opt.id

    # Set primary_property_id on forked plot
    if plot.primary_property_id and plot.primary_property_id in prop_id_map:
        forked.primary_property_id = prop_id_map[plot.primary_property_id]

    # Build task PV lookup: task_id → list of PropertyValues
    task_pv_map: dict[uuid.UUID, list] = defaultdict(list)
    for pv in all_pvs:
        task_pv_map[pv.task_id].append(pv)

    # Duplicate tasks with statuses reset + their property values
    fork_seqs = await next_task_sequence(auth.db, forked.id, len(tasks)) if tasks else []
    for task_idx, task in enumerate(tasks):
        new_task = Task(
            title=task.title,
            description=task.description,
            status="todo",
            order=task.order,
            sequence_number=fork_seqs[task_idx],
            due_date=task.due_date,
            ai_suggestions=task.ai_suggestions,
            plot_id=forked.id,
            created_by_id=auth.user_id,
        )
        auth.db.add(new_task)
        await auth.db.flush()

        # Duplicate property values
        for pv in task_pv_map.get(task.id, []):
            new_prop_id = prop_id_map.get(pv.property_id)
            if not new_prop_id:
                continue
            new_pv = PropertyValue(
                task_id=new_task.id,
                property_id=new_prop_id,
                value_text=pv.value_text,
                value_number=pv.value_number,
                value_date=pv.value_date,
                value_checkbox=pv.value_checkbox,
                value_option_id=option_id_map.get(pv.value_option_id) if pv.value_option_id else None,
            )
            auth.db.add(new_pv)

    await auth.db.commit()
    await auth.db.refresh(forked)
    return {"plot_id": str(forked.id)}


# =============================================================================
# EXPLORE / GALLERY ENDPOINT (no auth)
# =============================================================================

def _explore_plot_response(plot: Plot, share: PlotShare) -> dict:
    """Lightweight response for explore gallery items."""
    created_by_name = None
    if plot.created_by:
        created_by_name = plot.created_by.full_name or plot.created_by.email

    return ExplorePlotResponse(
        id=plot.id,
        name=plot.name,
        description=plot.description,
        intent=plot.intent,
        plot_score=plot.plot_score,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=plot.completed_tasks or 0,
        duration_days=plot.duration_days,
        tags=plot.tags or [],
        cover_image_url=plot.cover_image_url,
        icon=plot.icon,
        created_by_name=created_by_name,
        share_token=share.token,
        view_count=share.view_count,
        created_at=plot.created_at,
    )


@router.get("/explore", response_model=List[ExplorePlotResponse])
async def explore_plots(
    response: Response,
    intent: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Public gallery of plots opted-in for discovery. No auth required."""
    query = (
        select(Plot, PlotShare)
        .join(PlotShare, PlotShare.plot_id == Plot.id)
        .options(joinedload(Plot.created_by))
        .where(
            PlotShare.is_active == True,
            PlotShare.is_listed == True,
            Plot.status.notin_(["generating", "failed"]),
        )
    )
    if intent:
        query = query.where(Plot.intent == intent)
    if search:
        query = query.where(Plot.name.ilike(f"%{search}%"))

    query = query.order_by(PlotShare.view_count.desc()).offset(offset).limit(limit)

    result = await db.execute(query)
    rows = result.unique().all()

    response.headers["Cache-Control"] = "public, max-age=60"

    return [_explore_plot_response(plot, share) for plot, share in rows]
