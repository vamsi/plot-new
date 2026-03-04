"""Usage tracking endpoints."""
from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import cast, Date, select, func

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import PlotDep
from app.models.llm import LLMUsage
from app.models.artifact import Artifact
from app.models.plot import Plot
from app.models.task import Task
from app.models.user.token_account import UserTokenAccount
from app.models.user.credit_account import UserCreditAccount
from app.models.user.credit_transaction import CreditTransaction
from app.services.credits import get_or_create_account
from app.ai.pricing import OPERATION_COST_ESTIMATES

router = APIRouter()


# =============================================================================
# SHARED QUERY HELPERS
# =============================================================================


def _percentile(values: list[int], p: float) -> int | None:
    """Linear-interpolated percentile for a sorted or unsorted value list."""
    if not values:
        return None
    if len(values) == 1:
        return int(values[0])
    xs = sorted(values)
    rank = (len(xs) - 1) * p
    lo = int(rank)
    hi = min(lo + 1, len(xs) - 1)
    frac = rank - lo
    return int(round(xs[lo] + (xs[hi] - xs[lo]) * frac))


async def _get_usage_summary(db, user_id: UUID) -> dict:
    """Return aggregate token totals for a user."""
    result = await db.execute(
        select(
            func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("total_input"),
            func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("total_output"),
            func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("total_tokens"),
            func.coalesce(func.sum(LLMUsage.cost_cents), 0).label("total_cost_cents"),
            func.count(LLMUsage.id).label("total_requests"),
        ).where(LLMUsage.user_id == user_id)
    )
    row = result.one()
    return {
        "total_input_tokens": int(row.total_input),
        "total_output_tokens": int(row.total_output),
        "total_tokens": int(row.total_tokens),
        "total_cost_cents": int(row.total_cost_cents),
        "total_requests": row.total_requests,
    }


async def _get_usage_by_type(db, user_id: UUID) -> dict:
    """Return token usage grouped by request_type."""
    type_result = await db.execute(
        select(
            LLMUsage.request_type,
            func.sum(LLMUsage.total_tokens).label("tokens"),
            func.coalesce(func.sum(LLMUsage.cost_cents), 0).label("cost_cents"),
            func.count(LLMUsage.id).label("count"),
        )
        .where(LLMUsage.user_id == user_id)
        .group_by(LLMUsage.request_type)
    )
    latency_result = await db.execute(
        select(LLMUsage.request_type, LLMUsage.latency_ms)
        .where(
            LLMUsage.user_id == user_id,
            LLMUsage.latency_ms > 0,
        )
    )
    latencies_by_type: dict[str, list[int]] = {}
    for req_type, latency_ms in latency_result.all():
        key = req_type or "unknown"
        latencies_by_type.setdefault(key, []).append(int(latency_ms))

    return {
        (r.request_type or "unknown"): {
            "tokens": int(r.tokens or 0),
            "cost_cents": int(r.cost_cents or 0),
            "count": r.count,
            "p50_latency_ms": _percentile(latencies_by_type.get(r.request_type or "unknown", []), 0.5),
            "p95_latency_ms": _percentile(latencies_by_type.get(r.request_type or "unknown", []), 0.95),
        }
        for r in type_result.all()
    }


async def _get_latency_summary(db, user_id: UUID) -> dict:
    """Return overall request latency percentiles for the current user."""
    result = await db.execute(
        select(LLMUsage.latency_ms).where(
            LLMUsage.user_id == user_id,
            LLMUsage.latency_ms > 0,
        )
    )
    latencies = [int(r.latency_ms) for r in result.all()]
    avg = int(round(sum(latencies) / len(latencies))) if latencies else None
    result = await db.execute(
        select(
            func.max(LLMUsage.latency_ms).label("max_latency_ms"),
        ).where(
            LLMUsage.user_id == user_id,
            LLMUsage.latency_ms > 0,
        )
    )
    row = result.one_or_none()
    return {
        "p50_latency_ms": _percentile(latencies, 0.5),
        "p95_latency_ms": _percentile(latencies, 0.95),
        "avg_latency_ms": avg,
        "max_latency_ms": int(row.max_latency_ms) if row and row.max_latency_ms is not None else None,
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
    summary["latency"] = await _get_latency_summary(auth.db, auth.user_id)
    summary["by_type"] = await _get_usage_by_type(auth.db, auth.user_id)
    return summary


@router.get("/usage/detailed")
async def get_detailed_usage(
    page: int = Query(1, ge=1),
    per_page: int = Query(100, ge=1, le=200),
    auth: AuthContext = Depends(require_auth),
):
    """Get comprehensive usage data for the usage dashboard page."""

    # ── Summary totals + by type (shared helpers) ──
    summary = await _get_usage_summary(auth.db, auth.user_id)
    latency = await _get_latency_summary(auth.db, auth.user_id)
    by_type = await _get_usage_by_type(auth.db, auth.user_id)

    # ── Per-plot breakdown (using direct plot_id FK) ──
    by_plot_result = await auth.db.execute(
        select(
            LLMUsage.plot_id,
            Plot.name,
            func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("input_tokens"),
            func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("output_tokens"),
            func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("total_tokens"),
            func.coalesce(func.sum(LLMUsage.cost_cents), 0).label("cost_cents"),
            func.count(LLMUsage.id).label("request_count"),
            func.max(LLMUsage.created_at).label("last_used"),
        )
        .join(Plot, Plot.id == LLMUsage.plot_id)
        .where(
            LLMUsage.user_id == auth.user_id,
            LLMUsage.plot_id.isnot(None),
        )
        .group_by(LLMUsage.plot_id, Plot.name)
        .order_by(func.max(LLMUsage.created_at).desc())
        .limit(200)
    )
    by_plot = [
        {
            "plot_id": str(r.plot_id),
            "plot_name": r.name or "Untitled",
            "input_tokens": int(r.input_tokens or 0),
            "output_tokens": int(r.output_tokens or 0),
            "total_tokens": int(r.total_tokens or 0),
            "cost_cents": int(r.cost_cents or 0),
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
            func.coalesce(func.sum(LLMUsage.cost_cents), 0).label("cost_cents"),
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
            "cost_cents": int(r.cost_cents or 0),
            "requests": r.requests,
        }
        for r in daily_result.all()
    ]

    # ── Recent activity (paginated) ──
    total_count_result = await auth.db.execute(
        select(func.count(LLMUsage.id)).where(LLMUsage.user_id == auth.user_id)
    )
    recent_total = total_count_result.scalar() or 0

    offset = (page - 1) * per_page
    # Correlated subquery: for artifact-type rows, resolve the most recent artifact_id
    latest_artifact_id = (
        select(Artifact.id)
        .where(Artifact.task_id == LLMUsage.task_id)
        .order_by(Artifact.created_at.desc())
        .limit(1)
        .correlate(LLMUsage)
        .scalar_subquery()
        .label("artifact_id")
    )

    recent_result = await auth.db.execute(
        select(
            LLMUsage.id,
            LLMUsage.request_type,
            LLMUsage.input_tokens,
            LLMUsage.output_tokens,
            LLMUsage.total_tokens,
            LLMUsage.cost_cents,
            LLMUsage.plot_id,
            LLMUsage.task_id,
            LLMUsage.created_at,
            Plot.name.label("plot_name"),
            Task.title.label("task_title"),
            latest_artifact_id,
        )
        .outerjoin(Plot, Plot.id == LLMUsage.plot_id)
        .outerjoin(Task, Task.id == LLMUsage.task_id)
        .where(LLMUsage.user_id == auth.user_id)
        .order_by(LLMUsage.created_at.desc())
        .offset(offset)
        .limit(per_page)
    )
    recent = [
        {
            "id": str(r.id),
            "request_type": r.request_type or "unknown",
            "input_tokens": r.input_tokens,
            "output_tokens": r.output_tokens,
            "total_tokens": r.total_tokens,
            "cost_cents": r.cost_cents,
            "plot_id": str(r.plot_id) if r.plot_id else None,
            "plot_name": r.plot_name,
            "task_id": str(r.task_id) if r.task_id else None,
            "task_title": r.task_title,
            "artifact_id": str(r.artifact_id) if r.artifact_id else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in recent_result.all()
    ]

    return {
        **summary,
        "latency": latency,
        "by_type": by_type,
        "by_plot": by_plot,
        "daily": daily,
        "recent": recent,
        "recent_total": recent_total,
        "recent_page": page,
        "recent_per_page": per_page,
    }


@router.get("/usage/plot/{plot_id}")
async def get_plot_usage(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get token usage breakdown for a specific plot."""
    # Simple query using direct plot_id FK
    result = await auth.db.execute(
        select(
            LLMUsage.request_type,
            func.coalesce(func.sum(LLMUsage.total_tokens), 0).label("total_tokens"),
            func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("input_tokens"),
            func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("output_tokens"),
            func.coalesce(func.sum(LLMUsage.cost_cents), 0).label("cost_cents"),
            func.count(LLMUsage.id).label("count"),
        )
        .where(LLMUsage.plot_id == plot.id)
        .group_by(LLMUsage.request_type)
    )
    latency_result = await auth.db.execute(
        select(LLMUsage.request_type, LLMUsage.latency_ms).where(
            LLMUsage.plot_id == plot.id,
            LLMUsage.latency_ms > 0,
        )
    )
    latencies_by_type: dict[str, list[int]] = {}
    for req_type, latency_ms in latency_result.all():
        key = req_type or "unknown"
        latencies_by_type.setdefault(key, []).append(int(latency_ms))
    by_type = {}
    total_tokens = 0
    total_input = 0
    total_output = 0
    total_cost = 0
    total_requests = 0
    for r in result.all():
        req_type = r.request_type or "unknown"
        by_type[req_type] = {
            "total_tokens": int(r.total_tokens or 0),
            "input_tokens": int(r.input_tokens or 0),
            "output_tokens": int(r.output_tokens or 0),
            "cost_cents": int(r.cost_cents or 0),
            "request_count": r.count,
            "p50_latency_ms": _percentile(latencies_by_type.get(req_type, []), 0.5),
            "p95_latency_ms": _percentile(latencies_by_type.get(req_type, []), 0.95),
        }
        total_tokens += int(r.total_tokens or 0)
        total_input += int(r.input_tokens or 0)
        total_output += int(r.output_tokens or 0)
        total_cost += int(r.cost_cents or 0)
        total_requests += r.count

    return {
        "plot_id": str(plot.id),
        "total_tokens": total_tokens,
        "input_tokens": total_input,
        "output_tokens": total_output,
        "cost_cents": total_cost,
        "request_count": total_requests,
        "by_type": by_type,
    }


@router.get("/usage/token-account")
async def get_token_account(
    auth: AuthContext = Depends(require_auth),
):
    """Get cumulative token account counters (O(1) lookup)."""
    result = await auth.db.execute(
        select(UserTokenAccount).where(UserTokenAccount.user_id == auth.user_id)
    )
    account = result.scalar_one_or_none()
    if not account:
        return {
            "total_input_tokens": 0,
            "total_output_tokens": 0,
            "total_tokens": 0,
            "total_cost_cents": 0,
            "total_requests": 0,
        }
    return {
        "total_input_tokens": account.total_input_tokens,
        "total_output_tokens": account.total_output_tokens,
        "total_tokens": account.total_tokens,
        "total_cost_cents": account.total_cost_cents,
        "total_requests": account.total_requests,
    }


# =============================================================================
# CREDIT ENDPOINTS
# =============================================================================


@router.get("/credits")
async def get_credits(
    auth: AuthContext = Depends(require_auth),
):
    """Get credit balance and plan info for the current user."""
    account = await get_or_create_account(auth.db, auth.user_id)
    return {
        "credit_balance": account.credit_balance,
        "total_credits_granted": account.total_credits_granted,
        "total_credits_consumed": account.total_credits_consumed,
        "plan_tier": account.plan_tier,
        "monthly_allowance": account.monthly_allowance,
        "cycle_credits_used": account.cycle_credits_used,
        "cycle_reset_at": account.cycle_reset_at.isoformat() if account.cycle_reset_at else None,
    }


@router.get("/credits/transactions")
async def get_credit_transactions(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    auth: AuthContext = Depends(require_auth),
):
    """Get paginated credit transaction history."""
    total_result = await auth.db.execute(
        select(func.count(CreditTransaction.id)).where(
            CreditTransaction.user_id == auth.user_id,
        )
    )
    total = total_result.scalar() or 0

    offset = (page - 1) * per_page
    result = await auth.db.execute(
        select(CreditTransaction)
        .where(CreditTransaction.user_id == auth.user_id)
        .order_by(CreditTransaction.created_at.desc())
        .offset(offset)
        .limit(per_page)
    )
    transactions = [
        {
            "id": str(t.id),
            "amount": t.amount,
            "balance_after": t.balance_after,
            "transaction_type": t.transaction_type,
            "description": t.description,
            "vendor": t.vendor,
            "plot_id": str(t.plot_id) if t.plot_id else None,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        }
        for t in result.scalars().all()
    ]

    return {
        "transactions": transactions,
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.get("/credits/estimate")
async def estimate_credits(
    operation: str = Query(...),
    auth: AuthContext = Depends(require_auth),
):
    """Pre-flight: estimated cost for an operation + can_proceed flag.

    ``can_proceed`` is true when the user has a positive balance (we allow
    operations even if balance < estimate since actual cost may be lower).
    """
    account = await get_or_create_account(auth.db, auth.user_id)
    estimated = OPERATION_COST_ESTIMATES.get(operation, 20)
    return {
        "estimated_credits": estimated,
        "current_balance": account.credit_balance,
        "can_proceed": account.credit_balance > 0,
    }
