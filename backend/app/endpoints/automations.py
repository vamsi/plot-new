"""Automation endpoints — plot-scoped, template-driven automations."""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import (
    PlotDep, PlotWriteDep,
    AutomationDep, AutomationWriteDep,
)
from app.models.automation import Automation, AutomationRun
from app.schemas.automation import (
    AutomationCreate,
    AutomationUpdate,
    AutomationResponse,
    AutomationRunResponse,
    AutomationTestRequest,
    AutomationTemplateResponse,
)
from app.services.automation_templates import get_template, list_templates
from app.services.automation_scheduler import compute_next_run

logger = logging.getLogger(__name__)

router = APIRouter()


# =============================================================================
# HELPERS
# =============================================================================

def _automation_to_response(a: Automation) -> AutomationResponse:
    return AutomationResponse(
        id=a.id,
        plot_id=a.plot_id,
        created_by_id=a.created_by_id,
        name=a.name,
        icon=a.icon or "\u2699\ufe0f",
        is_enabled=a.is_enabled,
        template_key=a.template_key or "custom",
        trigger_type=a.trigger_type or "manual",
        trigger_config=a.trigger_config or {},
        prompt=a.prompt or "",
        next_scheduled_at=a.next_scheduled_at,
        run_count=a.run_count or 0,
        last_run_at=a.last_run_at,
        last_status=a.last_status,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


def _run_to_response(r: AutomationRun) -> AutomationRunResponse:
    return AutomationRunResponse(
        id=r.id,
        automation_id=r.automation_id,
        status=r.status,
        trigger_type=r.trigger_type,
        actions_taken=r.actions_taken or [],
        result_summary=r.result_summary,
        error_message=r.error_message,
        tokens_used=r.tokens_used or 0,
        run_steps=r.run_steps or [],
        started_at=r.started_at,
        finished_at=r.finished_at,
        created_at=r.created_at,
    )


# =============================================================================
# TEMPLATES
# NOTE: Must be before /automations/{automation_id} routes to avoid path
# parameter matching "templates" as a UUID.
# =============================================================================

@router.get("/automations/templates")
async def get_templates(
    auth: AuthContext = Depends(require_auth),
):
    """List available automation templates."""
    templates = list_templates()
    return [
        AutomationTemplateResponse(
            key=t["key"],
            name=t["name"],
            icon=t["icon"],
            trigger_type=t["trigger_type"],
            trigger_config=t["trigger_config"],
            prompt=t["prompt"],
            description=t["description"],
        ).model_dump(mode="json")
        for t in templates
    ]


# =============================================================================
# CRUD
# =============================================================================

@router.get("/plots/{plot_id}/automations")
async def list_automations(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """List automations for a plot."""
    result = await auth.db.execute(
        select(Automation)
        .where(Automation.plot_id == plot.id)
        .order_by(Automation.created_at.desc())
    )
    automations = result.scalars().all()
    return [_automation_to_response(a).model_dump(mode="json") for a in automations]


@router.post("/plots/{plot_id}/automations", status_code=201)
async def create_automation(
    data: AutomationCreate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new automation from a template or custom."""
    template = get_template(data.template_key)

    automation = Automation(
        plot_id=plot.id,
        created_by_id=auth.user_id,
        template_key=data.template_key,
        name=data.name or (template["name"] if template else "Custom automation"),
        icon=data.icon or (template["icon"] if template else "\u2699\ufe0f"),
        prompt=data.prompt or (template["prompt"] if template else ""),
        trigger_type=data.trigger_type or (template["trigger_type"] if template else "manual"),
        trigger_config=data.trigger_config or (template["trigger_config"] if template else {}),
        is_enabled=True,
    )

    # Compute next scheduled run if schedule trigger
    if automation.trigger_type == "schedule":
        automation.next_scheduled_at = compute_next_run(automation.trigger_config)

    auth.db.add(automation)
    await auth.db.commit()
    await auth.db.refresh(automation)
    return _automation_to_response(automation).model_dump(mode="json")


@router.get("/automations/{automation_id}")
async def get_automation(automation: AutomationDep):
    """Get automation detail."""
    return _automation_to_response(automation).model_dump(mode="json")


@router.patch("/automations/{automation_id}")
async def update_automation(
    data: AutomationUpdate,
    automation: AutomationWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update an automation."""
    update_data = data.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        setattr(automation, field, value)

    # Recompute next scheduled run
    if automation.trigger_type == "schedule":
        automation.next_scheduled_at = compute_next_run(automation.trigger_config)
    else:
        automation.next_scheduled_at = None

    await auth.db.commit()
    await auth.db.refresh(automation)
    return _automation_to_response(automation).model_dump(mode="json")


@router.delete("/automations/{automation_id}", status_code=204)
async def delete_automation(
    automation: AutomationWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete an automation."""
    await auth.db.delete(automation)
    await auth.db.commit()


# =============================================================================
# EXECUTION
# =============================================================================

@router.post("/automations/{automation_id}/test")
async def test_automation(
    automation: AutomationWriteDep,
    data: Optional[AutomationTestRequest] = None,
    auth: AuthContext = Depends(require_auth),
):
    """Test-run an automation synchronously."""
    from app.services.automation_runner import run_automation

    payload = (data.payload if data else None) or {}
    payload["trigger"] = "test"

    run = await run_automation(auth.db, automation, trigger_payload=payload)
    return _run_to_response(run).model_dump(mode="json")


@router.get("/automations/{automation_id}/runs")
async def list_runs(
    automation: AutomationDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """Get run history for an automation."""
    result = await auth.db.execute(
        select(AutomationRun)
        .where(AutomationRun.automation_id == automation.id)
        .order_by(AutomationRun.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    runs = result.scalars().all()
    return [_run_to_response(r).model_dump(mode="json") for r in runs]
