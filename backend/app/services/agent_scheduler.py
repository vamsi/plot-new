"""Agent Scheduler — runs cron-scheduled custom agents.

A lightweight asyncio loop started in main.py lifespan that checks every 60 seconds
for agents whose next_scheduled_at is past due and executes them.
"""
import asyncio
import logging
import random
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from croniter import croniter
from sqlalchemy import select

from app.core.database import async_session_maker
from app.models.base import utcnow
from app.models.custom_agent import CustomAgent

logger = logging.getLogger(__name__)

# Scheduler constants
SCHEDULER_BASE_INTERVAL = 60  # seconds
SCHEDULER_MAX_JITTER = 5  # seconds — prevents thundering herd on multi-instance starts
SCHEDULER_MAX_BACKOFF = 300  # seconds — max delay on repeated failures


def compute_next_run(cron_expr: str, timezone_str: str | None = None) -> datetime | None:
    """Compute the next run time for a cron expression."""
    try:
        if timezone_str:
            try:
                tz = ZoneInfo(timezone_str)
            except (ZoneInfoNotFoundError, KeyError):
                logger.warning("Unknown timezone: %s, falling back to UTC", timezone_str)
                tz = timezone.utc
            now = datetime.now(tz)
        else:
            now = datetime.now(timezone.utc)

        cron = croniter(cron_expr, now)
        next_time = cron.get_next(datetime)
        # Convert to UTC for storage
        if next_time.tzinfo is None:
            next_time = next_time.replace(tzinfo=timezone.utc)
        return next_time.astimezone(timezone.utc)
    except Exception:
        logger.warning("Invalid cron expression: %s", cron_expr)
        return None


def _get_schedule_trigger(agent: CustomAgent) -> dict | None:
    """Extract the first schedule trigger from trigger_config."""
    for trigger in (agent.trigger_config or []):
        if isinstance(trigger, dict) and trigger.get("type") == "schedule":
            return trigger
    return None


async def update_next_scheduled_at(db, agent: CustomAgent) -> None:
    """Compute and store the next scheduled run time."""
    schedule = _get_schedule_trigger(agent)
    if not schedule:
        if agent.next_scheduled_at is not None:
            agent.next_scheduled_at = None
        return

    cron_expr = schedule.get("cron")
    tz = schedule.get("timezone")
    if cron_expr:
        agent.next_scheduled_at = compute_next_run(cron_expr, tz)
    else:
        agent.next_scheduled_at = None


async def scheduler_loop():
    """Main scheduler loop — runs every ~60 seconds with jitter.

    Uses SELECT ... FOR UPDATE SKIP LOCKED for multi-worker safety.
    Applies exponential backoff on repeated failures.
    """
    consecutive_failures = 0

    while True:
        # Add jitter to prevent thundering herd across instances
        jitter = random.uniform(0, SCHEDULER_MAX_JITTER)
        if consecutive_failures > 0:
            # Exponential backoff: 60, 120, 240, ... capped at SCHEDULER_MAX_BACKOFF
            backoff = min(SCHEDULER_BASE_INTERVAL * (2 ** consecutive_failures), SCHEDULER_MAX_BACKOFF)
            await asyncio.sleep(backoff + jitter)
        else:
            await asyncio.sleep(SCHEDULER_BASE_INTERVAL + jitter)

        try:
            async with async_session_maker() as db:
                now = utcnow()

                # Find agents that are due to run
                # Use FOR UPDATE SKIP LOCKED so only one worker picks up each
                result = await db.execute(
                    select(CustomAgent)
                    .where(
                        CustomAgent.is_enabled == True,  # noqa: E712
                        CustomAgent.next_scheduled_at.isnot(None),
                        CustomAgent.next_scheduled_at <= now,
                    )
                    .with_for_update(skip_locked=True)
                )
                due_agents = result.scalars().all()

                for agent in due_agents:
                    # Compute next run time BEFORE running (so we don't miss)
                    await update_next_scheduled_at(db, agent)
                    await db.flush()

                    # Fire agent in background
                    agent_id = agent.id
                    asyncio.create_task(_run_scheduled_agent(agent_id))

                if due_agents:
                    await db.commit()
                    logger.info("Scheduler: triggered %d agents", len(due_agents))

            consecutive_failures = 0  # Reset on success
        except Exception:
            consecutive_failures += 1
            logger.exception("Agent scheduler error (failure #%d)", consecutive_failures)


async def _run_scheduled_agent(agent_id):
    """Run a scheduled agent with a schedule trigger payload."""
    try:
        from app.services.agent_runner import run_agent

        async with async_session_maker() as db:
            result = await db.execute(
                select(CustomAgent).where(CustomAgent.id == agent_id)
            )
            agent = result.scalar_one_or_none()
            if not agent or not agent.is_enabled:
                return

            trigger_payload = {
                "trigger": "schedule",
                "scheduled_time": utcnow().isoformat(),
            }

            await run_agent(db, agent, trigger_payload)
    except Exception:
        logger.exception("Failed to run scheduled agent %s", agent_id)
