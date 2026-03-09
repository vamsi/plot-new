"""Run Endpoints — Agentic run CRUD + step review operations."""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel as PydanticBaseModel

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import PlotDep, PlotWriteDep, RunDep, RunWriteDep, RunStepWriteDep
from app.models.plot_run import PlotRun, RunStep

from sqlalchemy import select

router = APIRouter()
logger = logging.getLogger("app.endpoints.runs")


# =============================================================================
# SCHEMAS
# =============================================================================


class CreateRunRequest(PydanticBaseModel):
    task_ids: list[str] | None = None  # None = all tasks
    max_concurrency: int = 5
    auto_approve: bool = False


class RejectStepRequest(PydanticBaseModel):
    feedback: str


class RunStepResponse(PydanticBaseModel):
    id: str
    run_id: str
    task_id: str
    artifact_type: str
    artifact_title: str
    agent_role: str | None
    status: str
    depends_on_step_ids: list[str]
    artifact_id: str | None
    review_status: str | None
    review_feedback: str | None
    attempt_number: int
    max_attempts: int
    error: str | None
    error_code: str | None
    started_at: str | None
    finished_at: str | None
    context_snapshot_length: int
    created_at: str
    updated_at: str


class RunResponse(PydanticBaseModel):
    id: str
    plot_id: str
    status: str
    total_steps: int
    completed_steps: int
    failed_steps: int
    max_concurrency: int
    auto_approve: bool
    cancel_requested: bool
    started_at: str | None
    finished_at: str | None
    error: str | None
    created_at: str
    updated_at: str


class RunDetailResponse(RunResponse):
    steps: list[RunStepResponse]
    run_plan: dict | None


# =============================================================================
# HELPERS
# =============================================================================


def _step_to_response(step: RunStep) -> RunStepResponse:
    return RunStepResponse(
        id=str(step.id),
        run_id=str(step.run_id),
        task_id=str(step.task_id),
        artifact_type=step.artifact_type,
        artifact_title=step.artifact_title,
        agent_role=step.agent_role,
        status=step.status,
        depends_on_step_ids=step.depends_on_step_ids or [],
        artifact_id=str(step.artifact_id) if step.artifact_id else None,
        review_status=step.review_status,
        review_feedback=step.review_feedback,
        attempt_number=step.attempt_number,
        max_attempts=step.max_attempts,
        error=step.error,
        error_code=step.error_code,
        started_at=step.started_at.isoformat() if step.started_at else None,
        finished_at=step.finished_at.isoformat() if step.finished_at else None,
        context_snapshot_length=step.context_snapshot_length or 0,
        created_at=step.created_at.isoformat(),
        updated_at=step.updated_at.isoformat(),
    )


def _run_to_response(run: PlotRun) -> RunResponse:
    return RunResponse(
        id=str(run.id),
        plot_id=str(run.plot_id),
        status=run.status,
        total_steps=run.total_steps,
        completed_steps=run.completed_steps,
        failed_steps=run.failed_steps,
        max_concurrency=run.max_concurrency,
        auto_approve=run.auto_approve,
        cancel_requested=run.cancel_requested,
        started_at=run.started_at.isoformat() if run.started_at else None,
        finished_at=run.finished_at.isoformat() if run.finished_at else None,
        error=run.error,
        created_at=run.created_at.isoformat(),
        updated_at=run.updated_at.isoformat(),
    )


def _run_to_detail(run: PlotRun, steps: list[RunStep]) -> RunDetailResponse:
    return RunDetailResponse(
        **_run_to_response(run).model_dump(),
        steps=[_step_to_response(s) for s in steps],
        run_plan=run.run_plan,
    )


async def _load_steps(db, run_id: UUID) -> list[RunStep]:
    """Load steps for a run, ordered by creation time."""
    result = await db.execute(
        select(RunStep)
        .where(RunStep.run_id == run_id)
        .order_by(RunStep.created_at)
    )
    return result.scalars().all()


# =============================================================================
# RUN CRUD
# =============================================================================


@router.post("/plots/{plot_id}/runs")
async def create_run(
    data: CreateRunRequest,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunDetailResponse:
    """Plan an agentic run for a plot."""
    from app.services.run_orchestrator import plan_run

    task_ids = [UUID(tid) for tid in data.task_ids] if data.task_ids else None
    try:
        run = await plan_run(
            auth.db,
            plot.id,
            auth.user_id,
            max_concurrency=data.max_concurrency,
            auto_approve=data.auto_approve,
            task_ids=task_ids,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    steps = await _load_steps(auth.db, run.id)
    return _run_to_detail(run, steps)


@router.get("/plots/{plot_id}/runs")
async def list_runs(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
) -> list[RunResponse]:
    """List all runs for a plot."""
    result = await auth.db.execute(
        select(PlotRun)
        .where(PlotRun.plot_id == plot.id)
        .order_by(PlotRun.created_at.desc())
    )
    runs = result.scalars().all()
    return [_run_to_response(r) for r in runs]


@router.get("/runs/{run_id}")
async def get_run(
    run: RunDep,
    auth: AuthContext = Depends(require_auth),
) -> RunDetailResponse:
    """Get a run with all its steps."""
    steps = await _load_steps(auth.db, run.id)
    return _run_to_detail(run, steps)


@router.post("/runs/{run_id}/start")
async def start_run_endpoint(
    run: RunWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunResponse:
    """Start execution of a planned run."""
    from app.services.run_orchestrator import start_run

    try:
        run = await start_run(auth.db, run.id, auth.user_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return _run_to_response(run)


@router.post("/runs/{run_id}/cancel")
async def cancel_run_endpoint(
    run: RunWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunResponse:
    """Cancel a running or paused run."""
    from app.services.run_orchestrator import cancel_run

    try:
        run = await cancel_run(auth.db, run.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return _run_to_response(run)


@router.post("/runs/{run_id}/resume")
async def resume_run_endpoint(
    run: RunWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunResponse:
    """Resume a paused run after reviews."""
    from app.services.run_orchestrator import resume_run

    try:
        run = await resume_run(auth.db, run.id, auth.user_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return _run_to_response(run)


@router.get("/runs/{run_id}/stream")
async def stream_run(
    run: RunDep,
    auth: AuthContext = Depends(require_auth),
):
    """SSE stream for real-time run progress."""
    from app.bgtasks.runs import stream_run_events

    return StreamingResponse(
        stream_run_events(str(run.id)),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# =============================================================================
# STEP OPERATIONS
# =============================================================================


@router.get("/runs/{run_id}/steps")
async def list_steps(
    run: RunDep,
    auth: AuthContext = Depends(require_auth),
) -> list[RunStepResponse]:
    """List all steps for a run."""
    steps = await _load_steps(auth.db, run.id)
    return [_step_to_response(s) for s in steps]


@router.post("/run-steps/{step_id}/approve")
async def approve_step_endpoint(
    step: RunStepWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunStepResponse:
    """Approve a step's generated artifact."""
    from app.services.run_orchestrator import approve_step

    try:
        step = await approve_step(auth.db, step.id, auth.user_id)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))

    return _step_to_response(step)


@router.post("/run-steps/{step_id}/reject")
async def reject_step_endpoint(
    data: RejectStepRequest,
    step: RunStepWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunStepResponse:
    """Reject a step and re-queue with feedback."""
    from app.services.run_orchestrator import reject_step

    try:
        step = await reject_step(auth.db, step.id, auth.user_id, data.feedback)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))

    return _step_to_response(step)


@router.post("/run-steps/{step_id}/retry")
async def retry_step_endpoint(
    step: RunStepWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunStepResponse:
    """Retry a failed step."""
    from app.services.run_orchestrator import retry_step

    try:
        step = await retry_step(auth.db, step.id, auth.user_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return _step_to_response(step)


@router.post("/runs/{run_id}/toggle-auto-approve")
async def toggle_auto_approve(
    run: RunWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> RunDetailResponse:
    """Toggle auto-approve on a run. When enabled, approves all pending steps."""
    from app.services.run_orchestrator import approve_all_pending

    run.auto_approve = not run.auto_approve
    if run.auto_approve:
        await approve_all_pending(auth.db, run.id, auth.user_id)
    await auth.db.commit()
    await auth.db.refresh(run)

    steps = await _load_steps(auth.db, run.id)
    return _run_to_detail(run, steps)


@router.post("/runs/{run_id}/approve-all")
async def approve_all_endpoint(
    run: RunWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Batch-approve all pending_review steps."""
    from app.services.run_orchestrator import approve_all_pending

    count = await approve_all_pending(auth.db, run.id, auth.user_id)
    return {"approved_count": count}
