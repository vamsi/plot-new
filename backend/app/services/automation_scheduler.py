"""Automation scheduler — cron scheduling for automations.

Replaces agent_scheduler.py. Queries automations table instead of custom_agents.
"""
import asyncio
import logging
import random
from datetime import datetime, timezone

from sqlalchemy import select

from app.core.database import async_session_maker
from app.models.automation import Automation
from app.models.base import utcnow

logger = logging.getLogger(__name__)


def compute_next_run(trigger_config: dict | None) -> datetime | None:
    """Compute the next run time from trigger_config.

    Supports simple cron-like schedules.
    """
    if not trigger_config:
        return None

    cron = trigger_config.get("cron")
    if not cron:
        return None

    try:
        from croniter import croniter
        tz_name = trigger_config.get("timezone", "UTC")
        try:
            import pytz
            tz = pytz.timezone(tz_name)
        except Exception:
            tz = timezone.utc

        now = datetime.now(tz)
        cron_iter = croniter(cron, now)
        return cron_iter.get_next(datetime).astimezone(timezone.utc)
    except ImportError:
        # croniter not installed — fall back to simple daily schedule
        logger.warning("croniter not installed; using 24h fallback for schedule automations")
        from datetime import timedelta
        return utcnow() + timedelta(hours=24)
    except Exception as e:
        logger.warning(f"Failed to parse cron expression '{cron}': {e}")
        return None


async def scheduler_loop():
    """Background loop that fires scheduled automations.

    Runs every 60 seconds + random jitter. Finds automations where
    next_scheduled_at <= now and runs them.
    """
    logger.info("Automation scheduler started")

    while True:
        jitter = random.uniform(0, 5)
        await asyncio.sleep(60 + jitter)

        try:
            async with async_session_maker() as db:
                now = utcnow()

                # Find due automations (schedule trigger, enabled, due now)
                result = await db.execute(
                    select(Automation)
                    .where(
                        Automation.trigger_type == "schedule",
                        Automation.is_enabled == True,  # noqa: E712
                        Automation.next_scheduled_at <= now,
                    )
                    .with_for_update(skip_locked=True)
                    .limit(10)
                )
                due_automations = result.scalars().all()

                for automation in due_automations:
                    # Update next_scheduled_at immediately to prevent double-firing
                    automation.next_scheduled_at = compute_next_run(automation.trigger_config)
                    await db.flush()

                    # Fire in background
                    asyncio.create_task(_run_scheduled(automation.id))

                if due_automations:
                    await db.commit()

        except asyncio.CancelledError:
            logger.info("Automation scheduler cancelled")
            return
        except Exception:
            logger.exception("Automation scheduler error")


async def _run_scheduled(automation_id):
    """Run a scheduled automation in a fresh DB session."""
    try:
        async with async_session_maker() as db:
            result = await db.execute(
                select(Automation).where(Automation.id == automation_id)
            )
            automation = result.scalar_one_or_none()
            if not automation or not automation.is_enabled:
                return

            from app.services.automation_runner import run_automation
            await run_automation(db, automation, trigger_payload={"trigger": "schedule"})
    except Exception:
        logger.exception("Failed to run scheduled automation %s", automation_id)
