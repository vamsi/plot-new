"""In-memory sliding window rate limiter per integration instance."""
import time
from collections import defaultdict
from threading import Lock
from uuid import UUID


class _SlidingWindow:
    """Per-instance sliding window counter."""

    def __init__(self):
        self.timestamps: list[float] = []

    def count_in_window(self, window_seconds: float) -> int:
        now = time.monotonic()
        cutoff = now - window_seconds
        self.timestamps = [t for t in self.timestamps if t > cutoff]
        return len(self.timestamps)

    def record(self):
        self.timestamps.append(time.monotonic())


_windows: dict[UUID, _SlidingWindow] = defaultdict(_SlidingWindow)
_lock = Lock()


def check_rate_limit(
    instance_id: UUID,
    per_minute: int = 60,
    per_hour: int = 600,
) -> bool:
    """Return True if the request is within limits, False if rate-limited."""
    with _lock:
        window = _windows[instance_id]
        if per_minute and window.count_in_window(60) >= per_minute:
            return False
        if per_hour and window.count_in_window(3600) >= per_hour:
            return False
        window.record()
        return True
