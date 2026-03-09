"""Agent Event Dispatcher — fires custom agents in response to domain events."""
import asyncio
import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models.custom_agent import CustomAgent

logger = logging.getLogger(__name__)


async def dispatch_to_agents(event_id: UUID, plot_id: UUID, event_type: str):
    """Check for custom agents that should trigger on this event and run them.

    Called from events.py _safe_dispatch() as a third handler alongside
    integration_dispatcher and notification_dispatcher.
    """
    async with async_session_maker() as db:
        # Find enabled agents scoped to this plot (BE-1: filter at DB level, not in Python)
        # This covers: crew members (plot_id set) and custom agents (plot_ids JSON array)
        from sqlalchemy import or_, cast, String
        result = await db.execute(
            select(CustomAgent).where(
                CustomAgent.is_enabled == True,  # noqa: E712
                or_(
                    # Crew members assigned to this specific plot
                    CustomAgent.plot_id == plot_id,
                    # Custom agents with empty plot_ids (all plots)
                    CustomAgent.plot_ids == [],
                    CustomAgent.plot_ids.is_(None),
                    # Custom agents with this plot_id in their list
                    # (JSONB contains check for the plot_id string)
                    CustomAgent.plot_ids.contains([str(plot_id)]),
                ),
            )
        )
        agents = result.scalars().all()

        for agent in agents:
            # Check trigger_config for matching event triggers
            trigger_config = agent.trigger_config or []
            for trigger in trigger_config:
                if not isinstance(trigger, dict):
                    continue
                if trigger.get("type") != "event":
                    continue

                events_list = trigger.get("events", [])
                if event_type not in events_list:
                    continue

                # Check optional filters
                # (filters are checked against the event payload in a future iteration)

                # Fire the agent in a background task
                agent_id = agent.id
                asyncio.create_task(
                    _run_agent_for_event(agent_id, plot_id, event_type, event_id)
                )
                break  # Only trigger once per agent per event


async def _run_agent_for_event(
    agent_id: UUID, plot_id: UUID, event_type: str, event_id: UUID
):
    """Run a single agent triggered by a domain event."""
    try:
        from app.services.agent_runner import run_agent

        async with async_session_maker() as db:
            result = await db.execute(
                select(CustomAgent).where(CustomAgent.id == agent_id)
            )
            agent = result.scalar_one_or_none()
            if not agent or not agent.is_enabled:
                return

            # Build trigger payload from event data
            from app.models.domain_event import DomainEvent
            event_result = await db.execute(
                select(DomainEvent).where(DomainEvent.id == event_id)
            )
            event = event_result.scalar_one_or_none()

            trigger_payload = {
                "trigger": "event",
                "event_type": event_type,
                "plot_id": str(plot_id),
                "event_id": str(event_id),
                "payload": event.payload if event else {},
            }

            # Loop prevention: skip if this event was caused by this agent
            if event and event.payload:
                source_agent_id = event.payload.get("source_agent_id")
                source_chain = event.payload.get("source_invocation_chain", [])
                if source_agent_id and (
                    str(source_agent_id) == str(agent_id)
                    or str(agent_id) in [str(x) for x in source_chain]
                ):
                    logger.debug(
                        "Skipping agent %s — event %s was caused by this agent",
                        agent_id, event_id,
                    )
                    return

            await run_agent(db, agent, trigger_payload)
    except Exception:
        logger.exception("Failed to run agent %s for event %s", agent_id, event_id)
