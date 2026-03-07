"""Custom Agents — CRUD, webhook trigger, test, execution history."""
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
    _plot_access_filter,
)
from app.middlewares.rate_limit import WebhookRateLimiter
from app.models.custom_agent import CustomAgent, AgentExecution
from app.models.plot import Plot
from app.schemas.agent import (
    AgentCreate,
    AgentUpdate,
    AgentResponse,
    AgentExecutionResponse,
    AgentTestRequest,
)
from app.services.agent_executor import execute_agent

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
        execution_count=agent.execution_count or 0,
        last_executed_at=agent.last_executed_at,
        created_at=agent.created_at,
        updated_at=agent.updated_at,
    )


def _execution_to_response(ex: AgentExecution) -> AgentExecutionResponse:
    return AgentExecutionResponse(
        id=ex.id,
        agent_id=ex.agent_id,
        status=ex.status,
        trigger_payload=ex.trigger_payload,
        actions_taken=ex.actions_taken or [],
        result_summary=ex.result_summary,
        error_message=ex.error_message,
        tokens_used=ex.tokens_used or 0,
        started_at=ex.started_at,
        finished_at=ex.finished_at,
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
        .where(CustomAgent.created_by_id == auth.user_id)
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
                    *_plot_access_filter(auth.user_id),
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
                    *_plot_access_filter(auth.user_id),
                )
            )
            if not plot_result.scalar_one_or_none():
                raise HTTPException(status_code=404, detail=f"Plot not found: {pid}")
        update_data["plot_ids"] = [str(pid) for pid in update_data["plot_ids"]]

    for field, value in update_data.items():
        setattr(agent, field, value)
    await auth.db.commit()
    await auth.db.refresh(agent)
    names = await _resolve_plot_names(auth.db, agent.plot_ids or [])
    return _agent_to_response(agent, names)


@router.delete("/agents/{agent_id}")
async def delete_agent(
    agent: AgentWriteDep,
    auth: AuthContext = Depends(require_auth),
) -> dict:
    """Delete an agent and all its executions."""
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
# TEST & EXECUTION
# =============================================================================

@router.post("/agents/{agent_id}/test")
async def test_agent(
    agent: AgentWriteDep,
    data: AgentTestRequest,
    auth: AuthContext = Depends(require_auth),
) -> AgentExecutionResponse:
    """Run the agent synchronously for testing. Returns the execution result."""
    try:
        execution = await asyncio.wait_for(
            execute_agent(auth.db, agent, data.payload),
            timeout=120.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Agent execution timed out")
    return _execution_to_response(execution)


@router.get("/agents/{agent_id}/executions")
async def list_executions(
    agent: AgentDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> list[AgentExecutionResponse]:
    """List execution history for an agent."""
    result = await auth.db.execute(
        select(AgentExecution)
        .where(AgentExecution.agent_id == agent.id)
        .order_by(AgentExecution.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    executions = result.scalars().all()
    return [_execution_to_response(ex) for ex in executions]


# =============================================================================
# PUBLIC WEBHOOK ENDPOINT (NO AUTH)
# =============================================================================

@router.post("/webhooks/agents/{webhook_token}")
async def webhook_trigger(
    background_tasks: BackgroundTasks,
    webhook_token: str = Path(...),
    payload: dict | None = None,
) -> dict:
    """Public webhook endpoint. Triggers agent execution in the background."""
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
                await execute_agent(db, agent, trigger_payload)

    background_tasks.add_task(_run_agent, agent_id, payload or {})

    return {"status": "accepted", "message": "Agent triggered"}
