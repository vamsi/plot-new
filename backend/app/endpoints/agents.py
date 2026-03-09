"""Custom Agents — CRUD, webhook trigger, test, run history."""
import asyncio
import secrets
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Query
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.core.database import async_session_maker
from app.endpoints.dependencies import (
    AgentDep,
    AgentWriteDep,
    PendingActionWriteDep,
    PlotDep,
    PlotWriteDep,
    plot_access_filter,
)
from app.middlewares.rate_limit import WebhookRateLimiter
from app.models.custom_agent import CustomAgent, AgentRun
from app.models.plot import Plot
from app.schemas.agent import (
    AgentCreate,
    AgentUpdate,
    AgentResponse,
    AgentRunResponse,
    AgentTestRequest,
    AgentPendingActionResponse,
    CrewMemberResponse,
    CrewMemberUpdate,
    CrewTriggerRequest,
    AgentInvocationResponse,
)
from app.services.crew import get_plot_crew, get_crew_with_recent_runs, get_crew_member_by_role
from app.services.agent_runner import run_agent

webhook_rate_limit = WebhookRateLimiter()

router = APIRouter()


# =============================================================================
# HELPERS
# =============================================================================

async def _resolve_plot_names(db, plot_ids: list) -> list[str]:
    """Look up plot names for a list of plot UUID strings."""
    if not plot_ids:
        return []
    uuids = [UUID(str(pid)) for pid in plot_ids]
    result = await db.execute(
        select(Plot.id, Plot.name).where(Plot.id.in_(uuids))
    )
    name_map = {row[0]: row[1] for row in result.all()}
    return [name_map.get(uid, "Unknown") for uid in uuids]


async def _build_plot_name_map(db, agents: list[CustomAgent]) -> dict[UUID, str]:
    """Batch-resolve plot names for multiple agents in a single query."""
    all_plot_ids: set[UUID] = set()
    for agent in agents:
        for pid in (agent.plot_ids or []):
            all_plot_ids.add(UUID(str(pid)))
    if not all_plot_ids:
        return {}
    result = await db.execute(
        select(Plot.id, Plot.name).where(Plot.id.in_(list(all_plot_ids)))
    )
    return {row[0]: row[1] for row in result.all()}


def _agent_to_response(agent: CustomAgent, plot_names: list[str] | None = None) -> AgentResponse:
    from app.core.config import settings
    base = settings.BACKEND_URL.rstrip("/")
    webhook_url = f"{base}/api/webhooks/agents/{agent.webhook_token}"
    raw_ids = agent.plot_ids or []
    plot_ids = [UUID(str(pid)) for pid in raw_ids]
    return AgentResponse(
        id=agent.id,
        name=agent.name,
        description=agent.description,
        icon=agent.icon or "\U0001f916",
        plot_ids=plot_ids,
        plot_names=plot_names or [],
        created_by_id=agent.created_by_id,
        instructions=agent.instructions or "",
        model=agent.model,
        enabled_tools=agent.enabled_tools or [],
        trigger_type=agent.trigger_type or "webhook",
        is_enabled=agent.is_enabled if agent.is_enabled is not None else True,
        webhook_url=webhook_url,
        webhook_token=agent.webhook_token,
        run_count=agent.run_count or 0,
        last_run_at=agent.last_run_at,
        max_actions_per_run=agent.max_actions_per_run or 20,
        max_runs_per_hour=agent.max_runs_per_hour or 30,
        max_tokens_per_run=agent.max_tokens_per_run or 50000,
        trigger_config=agent.trigger_config or [],
        requires_approval=agent.requires_approval or [],
        next_scheduled_at=agent.next_scheduled_at,
        role=agent.role or "custom",
        is_system=agent.is_system or False,
        plot_id=agent.plot_id,
        can_be_invoked=agent.can_be_invoked if agent.can_be_invoked is not None else True,
        invocable_by=agent.invocable_by or [],
        agent_description=agent.agent_description,
        max_depth=agent.max_depth or 3,
        created_at=agent.created_at,
        updated_at=agent.updated_at,
    )


def _run_to_response(ex: AgentRun) -> AgentRunResponse:
    return AgentRunResponse(
        id=ex.id,
        agent_id=ex.agent_id,
        status=ex.status,
        trigger_payload=ex.trigger_payload,
        actions_taken=ex.actions_taken or [],
        run_steps=ex.run_steps or [],
        result_summary=ex.result_summary,
        error_message=ex.error_message,
        tokens_used=ex.tokens_used or 0,
        started_at=ex.started_at,
        finished_at=ex.finished_at,
        root_run_id=ex.root_run_id,
        parent_run_id=ex.parent_run_id,
        invocation_depth=ex.invocation_depth or 0,
        invocation_input=ex.invocation_input,
        invocation_output=ex.invocation_output,
        token_budget=ex.token_budget,
        created_at=ex.created_at,
        updated_at=ex.updated_at,
    )


# =============================================================================
# CRUD
# =============================================================================

@router.get("/agents")
async def list_agents(
    auth: AuthContext = Depends(require_auth),
    plot_id: Optional[str] = Query(None),
) -> list[AgentResponse]:
    """List agents owned by the user, optionally filtered by plot."""
    query = (
        select(CustomAgent)
        .where(
            CustomAgent.created_by_id == auth.user_id,
            CustomAgent.is_system == False,  # noqa: E712  — Exclude crew members
        )
        .order_by(CustomAgent.created_at.desc())
    )
    result = await auth.db.execute(query)
    agents = result.scalars().all()

    # If filtering by plot_id, only return agents that include it (or have empty plot_ids = all)
    if plot_id:
        try:
            pid = UUID(plot_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid plot_id")
        agents = [a for a in agents if not a.plot_ids or str(pid) in [str(p) for p in a.plot_ids]]

    # Batch-resolve plot names in a single query
    name_map = await _build_plot_name_map(auth.db, agents)
    responses = []
    for agent in agents:
        uuids = [UUID(str(pid)) for pid in (agent.plot_ids or [])]
        names = [name_map.get(uid, "Unknown") for uid in uuids]
        responses.append(_agent_to_response(agent, names))
    return responses


@router.post("/agents")
async def create_agent(
    data: AgentCreate,
    auth: AuthContext = Depends(require_auth),
) -> AgentResponse:
    """Create a new custom agent. Empty plot_ids = works on all plots."""
    # Validate access to specified plots
    if data.plot_ids:
        for pid in data.plot_ids:
            plot_result = await auth.db.execute(
                select(Plot).where(
                    Plot.id == pid,
                    *plot_access_filter(auth.user_id),
                )
            )
            if not plot_result.scalar_one_or_none():
                raise HTTPException(status_code=404, detail=f"Plot not found: {pid}")

    agent = CustomAgent(
        name=data.name,
        description=data.description,
        icon=data.icon or "\U0001f916",
        plot_ids=[str(pid) for pid in data.plot_ids],
        created_by_id=auth.user_id,
        webhook_token=secrets.token_urlsafe(32),
    )
    auth.db.add(agent)
    await auth.db.commit()
    await auth.db.refresh(agent)
    names = await _resolve_plot_names(auth.db, agent.plot_ids or [])
    return _agent_to_response(agent, names)


@router.get("/agents/{agent_id}")
async def get_agent(
    agent: AgentDep,
    auth: AuthContext = Depends(require_auth),
) -> AgentResponse:
    """Get agent details."""
    names = await _resolve_plot_names(auth.db, agent.plot_ids or [])
    return _agent_to_response(agent, names)


@router.patch("/agents/{agent_id}")
async def update_agent(
    data: AgentUpdate,
    agent: AgentWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> AgentResponse:
    """Update an agent's configuration."""
    update_data = data.model_dump(exclude_unset=True)

    # Convert plot_ids UUIDs to strings for JSONB storage
    if "plot_ids" in update_data and update_data["plot_ids"] is not None:
        # Validate access to new plots
        for pid in update_data["plot_ids"]:
            plot_result = await auth.db.execute(
                select(Plot).where(
                    Plot.id == pid,
                    *plot_access_filter(auth.user_id),
                )
            )
            if not plot_result.scalar_one_or_none():
                raise HTTPException(status_code=404, detail=f"Plot not found: {pid}")
        update_data["plot_ids"] = [str(pid) for pid in update_data["plot_ids"]]

    # Serialize trigger_config Pydantic models to dicts for JSONB
    if "trigger_config" in update_data and update_data["trigger_config"] is not None:
        update_data["trigger_config"] = [
            tc.model_dump(mode="json", exclude_none=True) if hasattr(tc, "model_dump") else tc
            for tc in update_data["trigger_config"]
        ]

    for field, value in update_data.items():
        setattr(agent, field, value)

    # Recompute next_scheduled_at when trigger_config or is_enabled changes
    if "trigger_config" in update_data or "is_enabled" in update_data:
        from app.services.agent_scheduler import update_next_scheduled_at
        if agent.is_enabled:
            await update_next_scheduled_at(auth.db, agent)
        else:
            agent.next_scheduled_at = None

    await auth.db.commit()
    await auth.db.refresh(agent)
    names = await _resolve_plot_names(auth.db, agent.plot_ids or [])
    return _agent_to_response(agent, names)


@router.delete("/agents/{agent_id}")
async def delete_agent(
    agent: AgentWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Delete an agent and all its runs."""
    if agent.is_system:
        raise HTTPException(status_code=400, detail="System crew members cannot be deleted.")
    await auth.db.delete(agent)
    await auth.db.commit()
    return {"deleted": True}


# =============================================================================
# WEBHOOK MANAGEMENT
# =============================================================================

@router.post("/agents/{agent_id}/regenerate-webhook")
async def regenerate_webhook(
    agent: AgentWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Regenerate the webhook token for an agent."""
    agent.webhook_token = secrets.token_urlsafe(32)
    await auth.db.commit()
    await auth.db.refresh(agent)
    return {
        "webhook_token": agent.webhook_token,
        "webhook_url": _agent_to_response(agent).webhook_url,
    }


# =============================================================================
# TEST & RUN
# =============================================================================

@router.post("/agents/{agent_id}/test")
async def test_agent(
    agent: AgentWriteDep,
    data: AgentTestRequest,
    auth: AuthContext = Depends(require_auth),
) -> AgentRunResponse:
    """Run the agent synchronously for testing. Returns the run result."""
    try:
        run = await asyncio.wait_for(
            run_agent(auth.db, agent, data.payload),
            timeout=120.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Agent run timed out")
    return _run_to_response(run)


@router.get("/agents/{agent_id}/runs")
async def list_runs(
    agent: AgentDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> list[AgentRunResponse]:
    """List run history for an agent."""
    result = await auth.db.execute(
        select(AgentRun)
        .where(AgentRun.agent_id == agent.id)
        .order_by(AgentRun.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    runs = result.scalars().all()
    return [_run_to_response(r) for r in runs]


# =============================================================================
# APPROVAL WORKFLOW
# =============================================================================

@router.get("/agents/{agent_id}/pending-actions")
async def list_pending_actions(
    agent: AgentDep,
    auth: AuthContext = Depends(require_auth),
    status: Optional[str] = Query("pending"),
) -> list[AgentPendingActionResponse]:
    """List pending approval actions for an agent."""
    from app.models.agent_pending_action import AgentPendingAction
    query = (
        select(AgentPendingAction)
        .where(AgentPendingAction.agent_id == agent.id)
        .order_by(AgentPendingAction.created_at.desc())
    )
    if status:
        query = query.where(AgentPendingAction.status == status)
    result = await auth.db.execute(query)
    actions = result.scalars().all()
    return [
        AgentPendingActionResponse(
            id=a.id,
            run_id=a.run_id,
            agent_id=a.agent_id,
            tool_name=a.tool_name,
            tool_args=a.tool_args or {},
            status=a.status,
            reviewed_by_id=a.reviewed_by_id,
            reviewed_at=a.reviewed_at,
            result=a.result,
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in actions
    ]


@router.post("/agents/pending-actions/{action_id}/approve")
async def approve_action(
    action: PendingActionWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Approve a pending action and execute it."""
    from app.models.base import utcnow

    if action.status != "pending":
        raise HTTPException(status_code=400, detail=f"Action is already {action.status}")

    action.status = "approved"
    action.reviewed_by_id = auth.user_id
    action.reviewed_at = utcnow()
    await auth.db.commit()

    # TODO: Execute the approved tool action in a background task
    # For now, just mark as approved

    return {"status": "approved", "action_id": str(action.id)}


@router.post("/agents/pending-actions/{action_id}/reject")
async def reject_action(
    action: PendingActionWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Reject a pending action."""
    from app.models.base import utcnow

    if action.status != "pending":
        raise HTTPException(status_code=400, detail=f"Action is already {action.status}")

    action.status = "rejected"
    action.reviewed_by_id = auth.user_id
    action.reviewed_at = utcnow()
    await auth.db.commit()

    return {"status": "rejected", "action_id": str(action.id)}


# =============================================================================
# CREW ENDPOINTS
# =============================================================================

@router.get("/plots/{plot_id}/crew")
async def list_crew(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
) -> list[CrewMemberResponse]:
    """List crew members for a plot with recent activity."""
    members_with_runs = await get_crew_with_recent_runs(auth.db, plot.id)
    result = []
    for member, runs in members_with_runs:
        result.append(CrewMemberResponse(
            id=member.id,
            name=member.name,
            role=member.role,
            icon=member.icon or "\U0001f916",
            agent_description=member.agent_description,
            is_enabled=member.is_enabled if member.is_enabled is not None else True,
            enabled_tools=member.enabled_tools or [],
            instructions=member.instructions or "",
            max_actions_per_run=member.max_actions_per_run or 20,
            max_tokens_per_run=member.max_tokens_per_run or 50000,
            last_run_at=member.last_run_at,
            run_count=member.run_count or 0,
            recent_runs=[_run_to_response(r) for r in runs],
            created_at=member.created_at,
            updated_at=member.updated_at,
        ))
    return result


@router.patch("/plots/{plot_id}/crew/{role}")
async def update_crew_member(
    role: str,
    data: CrewMemberUpdate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> CrewMemberResponse:
    """Customize a crew member's instructions, tools, or guardrails."""
    member = await get_crew_member_by_role(auth.db, plot.id, role)
    if not member:
        raise HTTPException(status_code=404, detail=f"Crew member with role '{role}' not found")

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(member, field, value)

    await auth.db.commit()
    await auth.db.refresh(member)

    return CrewMemberResponse(
        id=member.id,
        name=member.name,
        role=member.role,
        icon=member.icon or "\U0001f916",
        agent_description=member.agent_description,
        is_enabled=member.is_enabled if member.is_enabled is not None else True,
        enabled_tools=member.enabled_tools or [],
        instructions=member.instructions or "",
        max_actions_per_run=member.max_actions_per_run or 20,
        max_tokens_per_run=member.max_tokens_per_run or 50000,
        last_run_at=member.last_run_at,
        run_count=member.run_count or 0,
        recent_runs=[],
        created_at=member.created_at,
        updated_at=member.updated_at,
    )


@router.post("/plots/{plot_id}/crew/trigger")
async def trigger_crew(
    data: CrewTriggerRequest,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> AgentRunResponse:
    """Manually trigger the plot's Lead (orchestrator) crew member."""
    lead = await get_crew_member_by_role(auth.db, plot.id, "orchestrator")
    if not lead:
        raise HTTPException(status_code=404, detail="Lead crew member not found. Plot may not have crew set up.")
    if not lead.is_enabled:
        raise HTTPException(status_code=400, detail="Lead crew member is disabled.")

    try:
        run = await asyncio.wait_for(
            run_agent(auth.db, lead, {
                "trigger": "manual",
                "task": data.task,
                "context": data.context,
                "plot_id": str(plot.id),
            }),
            timeout=120.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Crew run timed out")
    return _run_to_response(run)


@router.post("/plots/{plot_id}/crew/{role}/trigger")
async def trigger_crew_member(
    role: str,
    data: CrewTriggerRequest,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> AgentRunResponse:
    """Manually trigger a specific crew member by role."""
    member = await get_crew_member_by_role(auth.db, plot.id, role)
    if not member:
        raise HTTPException(status_code=404, detail=f"Crew member with role '{role}' not found")
    if not member.is_enabled:
        raise HTTPException(status_code=400, detail=f"Crew member '{member.name}' is disabled.")

    try:
        run = await asyncio.wait_for(
            run_agent(auth.db, member, {
                "trigger": "manual",
                "task": data.task,
                "context": data.context,
                "plot_id": str(plot.id),
            }),
            timeout=120.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Crew member run timed out")
    return _run_to_response(run)


@router.get("/agents/{agent_id}/runs/{run_id}/invocations")
async def list_run_invocations(
    agent: AgentDep,
    run_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> list[AgentInvocationResponse]:
    """List invocations made during a specific run."""
    from app.models.custom_agent import AgentInvocation, AgentRun
    result = await auth.db.execute(
        select(AgentInvocation)
        .where(AgentInvocation.caller_run_id == run_id)
        .order_by(AgentInvocation.created_at)
    )
    invocations = result.scalars().all()
    return [
        AgentInvocationResponse(
            id=inv.id,
            caller_run_id=inv.caller_run_id,
            callee_run_id=inv.callee_run_id,
            callee_agent_id=inv.callee_agent_id,
            task_description=inv.task_description,
            context=inv.context or {},
            result=inv.result,
            status=inv.status,
            depth=inv.depth,
            token_budget=inv.token_budget,
            tokens_used=inv.tokens_used or 0,
            timeout_seconds=inv.timeout_seconds or 120,
            completed_at=inv.completed_at,
            created_at=inv.created_at,
            updated_at=inv.updated_at,
        )
        for inv in invocations
    ]


# =============================================================================
# PUBLIC WEBHOOK ENDPOINT (NO AUTH)
# =============================================================================

@router.post("/webhooks/agents/{webhook_token}")
async def webhook_trigger(
    background_tasks: BackgroundTasks,
    webhook_token: str = Path(...),
    payload: dict | None = None,
) -> dict:
    """Public webhook endpoint. Triggers agent run in the background."""
    webhook_rate_limit.check(webhook_token)

    async with async_session_maker() as db:
        result = await db.execute(
            select(CustomAgent).where(
                CustomAgent.webhook_token == webhook_token,
            )
        )
        agent = result.scalar_one_or_none()

        if not agent or not agent.is_enabled:
            raise HTTPException(status_code=404, detail="Not found")

        agent_id = agent.id

    async def _run_agent(agent_id: UUID, trigger_payload: dict):
        async with async_session_maker() as db:
            result = await db.execute(select(CustomAgent).where(CustomAgent.id == agent_id))
            agent = result.scalar_one_or_none()
            if agent and agent.is_enabled:
                await run_agent(db, agent, trigger_payload)

    background_tasks.add_task(_run_agent, agent_id, payload or {})

    return {"status": "accepted", "message": "Agent triggered"}
