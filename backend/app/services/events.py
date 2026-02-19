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
    plan_id: UUID,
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
        plan_id=plan_id,
        task_id=task_id,
        user_id=user_id,
        payload=payload,
    )
    db.add(event)
    await db.commit()
    await db.refresh(event)

    # Fire-and-forget dispatch in a background task
    asyncio.create_task(_safe_dispatch(event.id, plan_id, event_type))
    return event


async def _safe_dispatch(event_id: UUID, plan_id: UUID, event_type: str):
    """Wrapper that catches all exceptions so the background task never crashes."""
    try:
        from app.services.integration_dispatcher import dispatch_event
        await dispatch_event(event_id, plan_id, event_type)
    except Exception:
        logger.exception("Failed to dispatch event %s", event_id)
