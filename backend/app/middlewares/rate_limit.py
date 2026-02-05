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
