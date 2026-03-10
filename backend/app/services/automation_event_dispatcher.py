"""Automation event dispatcher — fire event-triggered automations.

Replaces agent_event_dispatcher.py. Matches automations with event triggers.
"""
import asyncio
import logging
from uuid import UUID

from sqlalchemy import select

from app.core.database import async_session_maker
from app.models.automation import Automation
from app.models.domain_event import DomainEvent

logger = logging.getLogger(__name__)


async def dispatch_to_automations(event_id: UUID, plot_id: UUID, event_type: str):
    """Find automations with matching event triggers and run them."""
    async with async_session_maker() as db:
        # Load the event
        event_result = await db.execute(
            select(DomainEvent).where(DomainEvent.id == event_id)
        )
        event = event_result.scalar_one_or_none()
        if not event:
            return

        # Loop prevention: skip events that were created by an automation run
        payload = event.payload or {}
        if payload.get("_from_automation"):
            return

        # Find enabled event-triggered automations for this plot
        result = await db.execute(
            select(Automation).where(
                Automation.plot_id == plot_id,
                Automation.trigger_type == "event",
                Automation.is_enabled == True,  # noqa: E712
            )
        )
        automations = result.scalars().all()

        for automation in automations:
            config = automation.trigger_config or {}
            configured_event = config.get("event_type", "")

            # Match event type
            if configured_event and configured_event != event_type:
                continue

            # Fire in background
            asyncio.create_task(_run_event_triggered(automation.id, event_type, payload))


async def _run_event_triggered(automation_id: UUID, event_type: str, payload: dict):
    """Run an event-triggered automation in a fresh DB session."""
    try:
        async with async_session_maker() as db:
            result = await db.execute(
                select(Automation).where(Automation.id == automation_id)
            )
            automation = result.scalar_one_or_none()
            if not automation or not automation.is_enabled:
                return

            from app.services.automation_runner import run_automation
            await run_automation(
                db, automation,
                trigger_payload={
                    "trigger": "event",
                    "event": event_type,
                    **payload,
                },
            )
    except Exception:
        logger.exception("Failed to run event-triggered automation %s", automation_id)
