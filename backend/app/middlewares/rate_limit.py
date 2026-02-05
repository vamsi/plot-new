"""Rate limiting middleware for brute force protection."""
import time
from collections import defaultdict
from typing import Dict, Tuple
from fastapi import Request, HTTPException, status
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Simple in-memory rate limiting middleware.

    For production, use Redis-based rate limiting for distributed systems.
    """

    def __init__(self, app, requests_per_minute: int = None):
        super().__init__(app)
        self.requests_per_minute = requests_per_minute or settings.RATE_LIMIT_PER_MINUTE
        # Store: {ip: [(timestamp, count), ...]}
        self.requests: Dict[str, list] = defaultdict(list)
        # Store failed login attempts: {ip: [(timestamp, count), ...]}
        self.failed_logins: Dict[str, list] = defaultdict(list)

    def _clean_old_requests(self, ip: str, storage: Dict, window: int = 60):
        """Remove requests older than the window."""
        current_time = time.time()
        storage[ip] = [
            (ts, count) for ts, count in storage[ip]
            if current_time - ts < window
        ]

    def _get_request_count(self, ip: str, storage: Dict, window: int = 60) -> int:
        """Get total requests in the window."""
        self._clean_old_requests(ip, storage, window)
        return sum(count for _, count in storage[ip])

    def _add_request(self, ip: str, storage: Dict):
        """Add a request to the counter."""
        current_time = time.time()
        storage[ip].append((current_time, 1))

    async def dispatch(self, request: Request, call_next):
        # Get client IP
        client_ip = request.client.host if request.client else "unknown"

        # Check general rate limit
        request_count = self._get_request_count(client_ip, self.requests)
        if request_count >= self.requests_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": "60"}
            )

        self._add_request(client_ip, self.requests)

        # Process request
        response = await call_next(request)

        # Track failed login attempts for stricter limiting
        if request.url.path.endswith("/auth/login") and response.status_code == 401:
            self._add_request(client_ip, self.failed_logins)
            failed_count = self._get_request_count(client_ip, self.failed_logins, window=300)  # 5 min window

            # After 5 failed attempts in 5 minutes, add delay
            if failed_count >= 5:
                # In production, implement account lockout or CAPTCHA
                response.headers["X-RateLimit-Warning"] = "Multiple failed login attempts detected"

        return response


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
