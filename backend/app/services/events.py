"""Event bus — emit domain events and fire async dispatch."""
import asyncio
import logging
from uuid import UUID
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.domain_event import DomainEvent

logger = logging.getLogger(__name__)


async def emit_event(
    db: AsyncSession,
    event_type: str,
    plot_id: UUID,
    payload: dict,
    task_id: Optional[UUID] = None,
    user_id: Optional[UUID] = None,
) -> DomainEvent:
    """Write a DomainEvent row and kick off async dispatch.

    Call this AFTER the commit in the endpoint so the parent transaction
    is already visible to the dispatcher's fresh session.
    """
    event = DomainEvent(
        event_type=event_type,
        plot_id=plot_id,
        task_id=task_id,
        user_id=user_id,
        payload=payload,
    )
    db.add(event)
    await db.commit()
    await db.refresh(event)

    # Fire-and-forget dispatch in a background task
    asyncio.create_task(_safe_dispatch(event.id, plot_id, event_type))
    return event


async def emit_events_batch(
    db: AsyncSession,
    events: list[dict],
) -> None:
    """Write multiple DomainEvent rows in one commit, then dispatch each.

    Each dict: {event_type, plot_id, payload, task_id?, user_id?}
    """
    if not events:
        return

    domain_events: list[DomainEvent] = []
    for e in events:
        evt = DomainEvent(
            event_type=e["event_type"],
            plot_id=e["plot_id"],
            task_id=e.get("task_id"),
            user_id=e.get("user_id"),
            payload=e.get("payload", {}),
        )
        db.add(evt)
        domain_events.append(evt)

    await db.commit()

    for evt in domain_events:
        await db.refresh(evt)
        asyncio.create_task(_safe_dispatch(evt.id, evt.plot_id, evt.event_type))


async def _safe_dispatch(event_id: UUID, plot_id: UUID, event_type: str):
    """Wrapper that catches all exceptions so the background task never crashes."""
    try:
        from app.services.integration_dispatcher import dispatch_event
        await dispatch_event(event_id, plot_id, event_type)
    except Exception:
        logger.exception("Failed to dispatch event %s (integrations)", event_id)

    try:
        from app.services.notification_dispatcher import dispatch_notification
        await dispatch_notification(event_id, plot_id, event_type)
    except Exception:
        logger.exception("Failed to dispatch event %s (notifications)", event_id)

    try:
        from app.services.automation_event_dispatcher import dispatch_to_automations
        await dispatch_to_automations(event_id, plot_id, event_type)
    except Exception:
        logger.exception("Failed to dispatch event %s (automations)", event_id)
