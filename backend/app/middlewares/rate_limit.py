"""Rate limiting for auth endpoints via dependency injection."""
import time
from collections import defaultdict
from typing import Dict, Tuple
from fastapi import Request, HTTPException, status

from app.core.config import settings


class AuthRateLimiter:
    """
    Rate limiter for auth endpoints, used as a FastAPI dependency.

    For production, use Redis-based rate limiting for distributed systems.
    """

    def __init__(self, requests_per_minute: int = None):
        self.requests_per_minute = requests_per_minute or settings.RATE_LIMIT_PER_MINUTE
        self.requests: Dict[str, list] = defaultdict(list)

    def _clean_old_requests(self, ip: str, window: int = 60):
        """Remove requests older than the window."""
        current_time = time.time()
        self.requests[ip] = [
            (ts, count) for ts, count in self.requests[ip]
            if current_time - ts < window
        ]

    def _get_request_count(self, ip: str, window: int = 60) -> int:
        """Get total requests in the window."""
        self._clean_old_requests(ip, window)
        return sum(count for _, count in self.requests[ip])

    def _add_request(self, ip: str):
        """Add a request to the counter."""
        self.requests[ip].append((time.time(), 1))

    async def __call__(self, request: Request):
        """FastAPI dependency that rate-limits by client IP."""
        client_ip = request.client.host if request.client else "unknown"

        if self._get_request_count(client_ip) >= self.requests_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": "60"}
            )

        self._add_request(client_ip)


auth_rate_limit = AuthRateLimiter()


class LoginRateLimiter:
    """
    Dedicated rate limiter for login attempts.

    Implements progressive delays after failed attempts:
    - 1-3 failures: No delay
    - 4-5 failures: 5 second delay
    - 6-10 failures: 30 second delay
    - 10+ failures: Account temporarily locked (5 minutes)
    """

    def __init__(self):
        # Store: {identifier: [(timestamp, success), ...]}
        self.attempts: Dict[str, list] = defaultdict(list)
        self.lockouts: Dict[str, float] = {}  # {identifier: lockout_until_timestamp}

    def _clean_old_attempts(self, identifier: str, window: int = 300):
        """Remove attempts older than window (default 5 minutes)."""
        current_time = time.time()
        self.attempts[identifier] = [
            (ts, success) for ts, success in self.attempts[identifier]
            if current_time - ts < window
        ]

    def get_failed_attempts(self, identifier: str) -> int:
        """Get number of failed attempts in the window."""
        self._clean_old_attempts(identifier)
        return sum(1 for _, success in self.attempts[identifier] if not success)

    def is_locked_out(self, identifier: str) -> Tuple[bool, int]:
        """Check if identifier is locked out. Returns (is_locked, seconds_remaining)."""
        if identifier in self.lockouts:
            remaining = self.lockouts[identifier] - time.time()
            if remaining > 0:
                return True, int(remaining)
            else:
                del self.lockouts[identifier]
        return False, 0

    def record_attempt(self, identifier: str, success: bool):
        """Record a login attempt."""
        current_time = time.time()
        self.attempts[identifier].append((current_time, success))

        if success:
            # Clear failed attempts on successful login
            self.attempts[identifier] = [(current_time, True)]
            if identifier in self.lockouts:
                del self.lockouts[identifier]
        else:
            # Check if we need to lock out
            failed = self.get_failed_attempts(identifier)
            if failed >= 10:
                # Lock for 5 minutes
                self.lockouts[identifier] = current_time + 300

    def get_delay_seconds(self, identifier: str) -> int:
        """Get required delay before next attempt."""
        failed = self.get_failed_attempts(identifier)
        if failed >= 10:
            return 300  # 5 minutes
        elif failed >= 6:
            return 30
        elif failed >= 4:
            return 5
        return 0


# Global login rate limiter instance
login_rate_limiter = LoginRateLimiter()


# =============================================================================
# RESOURCE RATE LIMITER
# Per-user rate limiting for API resource endpoints
# =============================================================================

class ResourceRateLimiter:
    """
    Per-user rate limiter for API resource endpoints.

    Tracks requests per user (via Authorization token) with separate
    limits for read and write operations.

    For production, swap to Redis-based tracking for distributed systems.
    """

    def __init__(
        self,
        reads_per_minute: int = 100,
        writes_per_minute: int = 30,
    ):
        self.reads_per_minute = reads_per_minute
        self.writes_per_minute = writes_per_minute
        # {user_key: [(timestamp, ...)]}
        self._read_requests: Dict[str, list] = defaultdict(list)
        self._write_requests: Dict[str, list] = defaultdict(list)

    def _clean(self, store: Dict[str, list], key: str):
        cutoff = time.time() - 60
        store[key] = [ts for ts in store[key] if ts > cutoff]

    def _check(self, store: Dict[str, list], key: str, limit: int) -> bool:
        self._clean(store, key)
        if len(store[key]) >= limit:
            return False
        store[key].append(time.time())
        return True

    def _get_user_key(self, request: Request) -> str:
        auth = request.headers.get("authorization", "")
        if auth.startswith("Bearer "):
            # Use first 16 chars of token as key (enough to differentiate users)
            return f"user:{auth[7:23]}"
        client_ip = request.client.host if request.client else "unknown"
        return f"ip:{client_ip}"

    async def check_read(self, request: Request):
        """FastAPI dependency for rate-limiting read (GET) requests."""
        key = self._get_user_key(request)
        if not self._check(self._read_requests, key, self.reads_per_minute):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down.",
                headers={"Retry-After": "60"},
            )

    async def check_write(self, request: Request):
        """FastAPI dependency for rate-limiting write (POST/PATCH/DELETE) requests."""
        key = self._get_user_key(request)
        if not self._check(self._write_requests, key, self.writes_per_minute):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many write requests. Please slow down.",
                headers={"Retry-After": "60"},
            )


resource_rate_limiter = ResourceRateLimiter()


# =============================================================================
# PREVIEW RATE LIMITER
# Rate limiting for anonymous try-before-signup generation
# =============================================================================

def _get_client_ip(request: Request) -> str:
    """Extract the real client IP, respecting X-Forwarded-For behind a reverse proxy.

    Takes only the *leftmost* (client-originated) address from X-Forwarded-For.
    Falls back to request.client.host for direct connections.
    """
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        # First IP in the chain is the original client
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


class PreviewRateLimiter:
    """
    Three-layer rate limiter for anonymous preview generation.

    - Per-device: 1 generation per device cookie (httponly, 24h)
    - Per-IP: 2 per IP per 24h
    - Global: 500 per hour safety valve

    Defence-in-depth notes:
    - Device cookie is httponly+samesite=lax (set by the endpoint).
    - IP extracted via X-Forwarded-For for proxy-aware deployments.
    - In-memory storage is acceptable for single-worker; swap to Redis
      for multi-worker production deployments.
    """

    def __init__(
        self,
        per_device: int = 1,
        per_ip: int = 2,
        global_per_hour: int = 500,
    ):
        self.per_device = per_device
        self.per_ip = per_ip
        self.global_per_hour = global_per_hour

        # {device_id: timestamp} — one entry per device
        self._device_timestamps: Dict[str, float] = {}
        # {ip: [timestamps]}
        self._ip_timestamps: Dict[str, list] = defaultdict(list)
        # [timestamps] — global
        self._global_timestamps: list = []

    def _clean_window(self, timestamps: list, window: int) -> list:
        cutoff = time.time() - window
        return [ts for ts in timestamps if ts > cutoff]

    def check(self, request: Request, device_id: str | None = None) -> None:
        """Check all three rate limit layers. Raises HTTPException(429) if exceeded."""
        now = time.time()
        client_ip = _get_client_ip(request)

        # Layer 1: Per-device (24h window)
        if device_id and device_id in self._device_timestamps:
            if now - self._device_timestamps[device_id] < 86400:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="You've already generated a preview. Sign up to create more!",
                    headers={"Retry-After": "86400"},
                )

        # Layer 2: Per-IP (24h window)
        self._ip_timestamps[client_ip] = self._clean_window(
            self._ip_timestamps[client_ip], 86400
        )
        if len(self._ip_timestamps[client_ip]) >= self.per_ip:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many preview generations. Sign up for unlimited access!",
                headers={"Retry-After": "3600"},
            )

        # Layer 3: Global (1h window)
        self._global_timestamps = self._clean_window(self._global_timestamps, 3600)
        if len(self._global_timestamps) >= self.global_per_hour:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Our servers are busy. Please try again shortly.",
                headers={"Retry-After": "300"},
            )

    def record(self, request: Request, device_id: str | None = None) -> None:
        """Record a successful generation."""
        now = time.time()
        client_ip = _get_client_ip(request)

        if device_id:
            self._device_timestamps[device_id] = now
        self._ip_timestamps[client_ip].append(now)
        self._global_timestamps.append(now)


preview_rate_limiter = PreviewRateLimiter()
