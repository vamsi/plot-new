"""
Cache Service
=============
Redis-backed cache with no-op fallback when Redis is unavailable.
Uses the same lazy Redis connection as auth.py.
"""

import json
import logging
from typing import Optional

from app.core.config import settings

logger = logging.getLogger(__name__)

# =============================================================================
# REDIS CLIENT (lazy-initialized, shared with auth.py)
# =============================================================================

_redis_client = None


def _get_redis():
    """Get Redis client, or None if unavailable."""
    global _redis_client
    if _redis_client is not None:
        return _redis_client if _redis_client else None

    try:
        import redis
        _redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        _redis_client.ping()
        logger.info("Redis connected for cache service")
        return _redis_client
    except (ImportError, ConnectionError, OSError) as e:
        _redis_client = False  # Mark as unavailable so we don't retry
        logger.info("Redis unavailable for caching (%s), cache is no-op", e)
        return None


# =============================================================================
# CACHE SERVICE
# =============================================================================

class CacheService:
    """Simple Redis cache with JSON serialization and TTL support."""

    def get(self, key: str) -> Optional[str]:
        """Get a cached value by key. Returns None on miss or if Redis unavailable."""
        r = _get_redis()
        if not r:
            return None
        try:
            return r.get(key)
        except Exception:
            return None

    def set(self, key: str, value: str, ttl: int = 30) -> None:
        """Set a cached value with TTL in seconds."""
        r = _get_redis()
        if not r:
            return
        try:
            r.set(key, value, ex=ttl)
        except Exception:
            pass

    def invalidate(self, pattern: str) -> None:
        """Delete all keys matching a glob pattern (e.g. 'plots:user:*')."""
        r = _get_redis()
        if not r:
            return
        try:
            cursor = 0
            while True:
                cursor, keys = r.scan(cursor, match=pattern, count=100)
                if keys:
                    r.delete(*keys)
                if cursor == 0:
                    break
        except Exception:
            pass

    def get_json(self, key: str) -> Optional[dict]:
        """Get and deserialize a JSON-cached value."""
        raw = self.get(key)
        if raw is None:
            return None
        try:
            return json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return None

    def set_json(self, key: str, value: dict, ttl: int = 30) -> None:
        """Serialize and cache a JSON value."""
        try:
            self.set(key, json.dumps(value, default=str), ttl)
        except (TypeError, ValueError):
            pass


cache = CacheService()
