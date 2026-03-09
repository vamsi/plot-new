"""
Background Run Task Infrastructure
=====================================
In-memory registry + SSE streaming for agentic runs.
Mirrors the pattern in bgtasks/artifacts.py.

Usage:
    from app.bgtasks.runs import get_run_task, stream_run_events, RunBgTask

    run_bg = RunBgTask(run_id=str(run.id))
    register_run_task(run_bg)
    async for event_str in stream_run_events(str(run.id)):
        yield event_str
"""

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from typing import AsyncGenerator

logger = logging.getLogger("app.bgtasks.runs")

# In-memory registry of running/completed run tasks, keyed by run_id (str)
_tasks: dict[str, "RunBgTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes

# Max SSE events to retain in memory per run
_MAX_EVENTS = 200


@dataclass
class RunBgTask:
    """In-memory tracking for an agentic run background task."""
    run_id: str
    events: list[dict] = field(default_factory=list)
    done: bool = False
    error: str | None = None
    _asyncio_task: asyncio.Task | None = field(default=None, repr=False)
    _done_at: float | None = field(default=None, repr=False)

    def emit(self, event: dict):
        self.events.append(event)
        # Cap events to prevent unbounded memory growth
        if len(self.events) > _MAX_EVENTS:
            self.events = self.events[:10] + self.events[-(_MAX_EVENTS - 10):]


def get_run_task(run_id: str) -> RunBgTask | None:
    return _tasks.get(run_id)


def register_run_task(bg_task: RunBgTask) -> None:
    _cleanup_old_tasks()
    _tasks[bg_task.run_id] = bg_task


async def stream_run_events(run_id: str) -> AsyncGenerator[str, None]:
    """Async generator that yields SSE-formatted strings from a run task."""
    task = _tasks.get(run_id)
    if not task:
        yield _sse({"type": "error", "data": {"message": "No run task found"}})
        return

    cursor = 0
    while True:
        while cursor < len(task.events):
            yield _sse(task.events[cursor])
            cursor += 1

        if task.done:
            break

        await asyncio.sleep(0.1)


def _cleanup_old_tasks():
    """Remove completed tasks older than _CLEANUP_AGE_SECONDS from the registry."""
    now = time.monotonic()
    stale = [
        rid for rid, t in _tasks.items()
        if t.done and t._done_at and (now - t._done_at) > _CLEANUP_AGE_SECONDS
    ]
    for rid in stale:
        del _tasks[rid]


def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
