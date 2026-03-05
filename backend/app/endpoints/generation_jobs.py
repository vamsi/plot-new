"""Generation Jobs endpoints - list, detail, cancel, retry."""
from app.models.base import utcnow
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func

from app.core.auth_context import AuthContext, require_auth
from app.models.generation_job import GenerationJob
from app.models.artifact import Artifact
from app.models.plot import Plot
from app.endpoints.dependencies import GenerationJobDep
from app.bgtasks.artifacts import start_retry, get_task as get_batch_task

router = APIRouter()


def _job_to_response(job: GenerationJob, plot_name: str | None = None) -> dict:
    """Convert a GenerationJob to API response dict."""
    return {
        "id": str(job.id),
        "plot_id": str(job.plot_id),
        "plot_name": plot_name,
        "created_by_id": str(job.created_by_id) if job.created_by_id else None,
        "status": job.status,
        "total_artifacts": job.total_artifacts,
        "completed_artifacts": job.completed_artifacts,
        "failed_artifacts": job.failed_artifacts,
        "cancel_requested": job.cancel_requested,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
        "error": job.error,
        "state_log": job.state_log or [],
    }


@router.get("/generation-jobs")
async def list_generation_jobs(
    auth: AuthContext = Depends(require_auth),
):
    """List generation jobs for the authenticated user (last 20)."""
    result = await auth.db.execute(
        select(GenerationJob, Plot.name.label("plot_name"))
        .join(Plot, GenerationJob.plot_id == Plot.id)
        .where(GenerationJob.created_by_id == auth.user_id)
        .order_by(GenerationJob.created_at.desc())
        .limit(20)
    )
    rows = result.all()
    return [_job_to_response(row[0], plot_name=row[1]) for row in rows]


@router.get("/generation-jobs/{job_id}")
async def get_generation_job(
    job: GenerationJobDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get generation job detail with artifact status breakdown."""
    # Load plot name
    plot = await auth.db.get(Plot, job.plot_id)
    plot_name = plot.name if plot else None

    resp = _job_to_response(job, plot_name=plot_name)

    # Artifact status breakdown
    summary_result = await auth.db.execute(
        select(
            Artifact.generation_status,
            func.count(),
        )
        .where(Artifact.generation_job_id == job.id)
        .group_by(Artifact.generation_status)
    )
    resp["artifact_summary"] = {
        row[0]: row[1] for row in summary_result.all()
    }

    return resp


@router.post("/generation-jobs/{job_id}/cancel")
async def cancel_generation_job(
    job: GenerationJobDep,
    auth: AuthContext = Depends(require_auth),
):
    """Request cancellation of a generation job."""
    if job.status not in ("pending", "running"):
        return {"status": job.status, "message": "Job is not active"}

    job.cancel_requested = True
    job.state_log = [
        *(job.state_log or []),
        {"ts": utcnow().isoformat(), "to": "cancel_requested", "reason": "user_request"},
    ]
    await auth.db.commit()

    return {"status": "cancelling"}


@router.post("/generation-jobs/{job_id}/retry")
async def retry_generation_job(
    job: GenerationJobDep,
    auth: AuthContext = Depends(require_auth),
):
    """Retry failed artifacts from a completed/failed generation job."""
    if job.status in ("pending", "running"):
        raise HTTPException(status_code=409, detail="Job is still active")

    if (job.failed_artifacts or 0) == 0:
        raise HTTPException(status_code=400, detail="No failed artifacts to retry")

    # Check no batch already running for this plot
    existing_task = get_batch_task(str(job.plot_id))
    if existing_task and not existing_task.done:
        raise HTTPException(status_code=409, detail="A batch is already running for this plot")

    retry_result = await start_retry(
        job_id=job.id,
        user_id=auth.user_id,
        db=auth.db,
    )

    if not retry_result:
        raise HTTPException(status_code=400, detail="No failed artifacts found to retry")

    new_job, _ = retry_result
    return {
        "job_id": str(new_job.id),
        "total_artifacts": new_job.total_artifacts,
        "status": "running",
    }
