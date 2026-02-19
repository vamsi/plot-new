"""Usage tracking endpoints."""
from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import case, cast, or_, Date, select, func, union_all
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import PlotDep
from app.models.llm import LLMUsage
from app.models.task import Task
from app.models.plot import Plot
from app.models.thread import Thread

router = APIRouter()


# =============================================================================
# SHARED QUERY HELPERS
# =============================================================================


async def _get_usage_summary(db, user_id: UUID) -> dict:
    """Return aggregate token totals for a user."""
    result = await db.execute(
        select(
            func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("total_input"),
            func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("total_output"),
            func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("total_tokens"),
            func.count(LLMUsage.id).label("total_requests"),
        ).where(LLMUsage.user_id == user_id)
    )
    row = result.one()
    return {
        "total_input_tokens": int(row.total_input),
        "total_output_tokens": int(row.total_output),
        "total_tokens": int(row.total_tokens),
        "total_requests": row.total_requests,
    }


async def _get_usage_by_type(db, user_id: UUID) -> dict:
    """Return token usage grouped by request_type."""
    type_result = await db.execute(
        select(
            LLMUsage.request_type,
            func.sum(LLMUsage.total_tokens).label("tokens"),
            func.count(LLMUsage.id).label("count"),
        )
        .where(LLMUsage.user_id == user_id)
        .group_by(LLMUsage.request_type)
    )
    return {
        r.request_type or "unknown": {"tokens": int(r.tokens or 0), "count": r.count}
        for r in type_result.all()
    }


# =============================================================================
# ENDPOINTS
# =============================================================================


@router.get("/usage")
async def get_usage(
    auth: AuthContext = Depends(require_auth),
):
    """Get aggregated token usage for the current user."""
    summary = await _get_usage_summary(auth.db, auth.user_id)
    summary["by_type"] = await _get_usage_by_type(auth.db, auth.user_id)
    return summary


@router.get("/usage/detailed")
async def get_detailed_usage(
    auth: AuthContext = Depends(require_auth),
):
    """Get comprehensive usage data for the usage dashboard page."""

    # ── Summary totals + by type (shared helpers) ──
    summary = await _get_usage_summary(auth.db, auth.user_id)
    by_type = await _get_usage_by_type(auth.db, auth.user_id)

    # ── Per-plot breakdown ──
    # Two paths to resolve plot_id:
    # 1. Thread-based: LLMUsage.thread_id → Thread.plot_id or Thread.task_id → Task.plot_id
    # 2. extra_data-based: LLMUsage.extra_data->>'task_id' → Task.plot_id (for attachments)
    # Path 1: Thread-linked records
    thread_subq = (
        select(
            case(
                (Thread.plot_id.isnot(None), Thread.plot_id),
                else_=Task.plot_id,
            ).label("resolved_plot_id"),
            LLMUsage.total_tokens.label("usage_tokens"),
            LLMUsage.id.label("usage_id"),
            LLMUsage.created_at.label("usage_created_at"),
        )
        .select_from(LLMUsage)
        .outerjoin(Thread, LLMUsage.thread_id == Thread.id)
        .outerjoin(Task, Thread.task_id == Task.id)
        .where(
            LLMUsage.user_id == auth.user_id,
            LLMUsage.thread_id.isnot(None),
        )
    )

    # Path 2: Task-linked records (attachments stored task_id in extra_data)
    task_subq = (
        select(
            Task.plot_id.label("resolved_plot_id"),
            LLMUsage.total_tokens.label("usage_tokens"),
            LLMUsage.id.label("usage_id"),
            LLMUsage.created_at.label("usage_created_at"),
        )
        .select_from(LLMUsage)
        .join(
            Task,
            Task.id == cast(
                LLMUsage.extra_data["task_id"].astext,
                PG_UUID,
            ),
        )
        .where(
            LLMUsage.user_id == auth.user_id,
            LLMUsage.thread_id.is_(None),
            LLMUsage.extra_data["task_id"].astext.isnot(None),
        )
    )

    combined = union_all(thread_subq, task_subq).subquery()

    by_plot_result = await auth.db.execute(
        select(
            combined.c.resolved_plot_id,
            Plot.name,
            func.coalesce(func.sum(combined.c.usage_tokens), 0).label("total_tokens"),
            func.count(combined.c.usage_id).label("request_count"),
            func.max(combined.c.usage_created_at).label("last_used"),
        )
        .join(Plot, Plot.id == combined.c.resolved_plot_id)
        .where(combined.c.resolved_plot_id.isnot(None))
        .group_by(combined.c.resolved_plot_id, Plot.name)
        .order_by(func.sum(combined.c.usage_tokens).desc())
        .limit(50)
    )
    by_plot = [
        {
            "plot_id": str(r.resolved_plot_id),
            "plot_name": r.name or "Untitled",
            "total_tokens": int(r.total_tokens or 0),
            "request_count": r.request_count,
            "last_used": r.last_used.isoformat() if r.last_used else None,
        }
        for r in by_plot_result.all()
    ]

    # ── Daily time series (last 30 days) ──
    thirty_days_ago = date.today() - timedelta(days=30)
    daily_result = await auth.db.execute(
        select(
            cast(LLMUsage.created_at, Date).label("day"),
            func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("tokens"),
            func.count(LLMUsage.id).label("requests"),
        )
        .where(
            LLMUsage.user_id == auth.user_id,
            LLMUsage.created_at >= thirty_days_ago,
        )
        .group_by(cast(LLMUsage.created_at, Date))
        .order_by(cast(LLMUsage.created_at, Date))
    )
    daily = [
        {
            "date": str(r.day),
            "tokens": int(r.tokens or 0),
            "requests": r.requests,
        }
        for r in daily_result.all()
    ]

    # ── Recent activity (last 20) ──
    recent_result = await auth.db.execute(
        select(LLMUsage)
        .where(LLMUsage.user_id == auth.user_id)
        .order_by(LLMUsage.created_at.desc())
        .limit(20)
    )
    recent = [
        {
            "id": str(r.id),
            "request_type": r.request_type or "unknown",
            "input_tokens": r.input_tokens,
            "output_tokens": r.output_tokens,
            "total_tokens": r.total_tokens,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in recent_result.scalars().all()
    ]

    return {
        **summary,
        "by_type": by_type,
        "by_plot": by_plot,
        "daily": daily,
        "recent": recent,
    }


@router.get("/usage/plot/{plot_id}")
async def get_plot_usage(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get token usage breakdown for a specific plot."""
    plot_id = plot.id

    # Get all thread IDs linked to this plot (task-level + plot-level)
    thread_result = await auth.db.execute(
        select(Thread.id).where(
            or_(
                Thread.task_id.in_(
                    select(Task.id).where(Task.plot_id == plot_id)
                ),
                Thread.plot_id == plot_id,
            )
        )
    )
    thread_ids = list(thread_result.scalars().all())

    if thread_ids:
        result = await auth.db.execute(
            select(
                func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("total_tokens"),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("input_tokens"),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("output_tokens"),
                func.count(LLMUsage.id).label("count"),
            ).where(LLMUsage.thread_id.in_(thread_ids))
        )
        row = result.one()
        chat_tokens = int(row.total_tokens)
        chat_input = int(row.input_tokens)
        chat_output = int(row.output_tokens)
        chat_count = row.count
    else:
        chat_tokens = chat_input = chat_output = chat_count = 0

    return {
        "plot_id": str(plot_id),
        "chat": {
            "total_tokens": chat_tokens,
            "input_tokens": chat_input,
            "output_tokens": chat_output,
            "request_count": chat_count,
        },
    }
