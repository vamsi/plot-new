"""Authentication service with passwordless support."""
import json
import logging
import secrets
import time
from typing import Optional, Dict, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.schemas.user import UserCreate
from app.core.security import get_password_hash, verify_password, create_access_token, create_refresh_token, decode_token
from app.core.config import settings

logger = logging.getLogger(__name__)


# =============================================================================
# REDIS CLIENT (lazy-initialized)
# =============================================================================

_redis_client = None


def _get_redis():
    """Get Redis client, or None if unavailable."""
    global _redis_client
    if _redis_client is not None:
        return _redis_client

    try:
        import redis
        _redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        _redis_client.ping()
        logger.info("Redis connected for auth stores")
        return _redis_client
    except (ImportError, ConnectionError, OSError) as e:
        _redis_client = False  # Mark as unavailable so we don't retry
        logger.info("Redis unavailable (%s), using in-memory auth stores", e)
        return None


# =============================================================================
# VERIFICATION CODE STORAGE
# Uses Redis when available, falls back to in-memory
# =============================================================================

class VerificationCodeStore:
    """In-memory store for verification codes."""

    def __init__(self):
        self._codes: Dict[str, Tuple[str, float, int]] = {}
        self._max_attempts = 5
        self._code_ttl = 600  # 10 minutes

    def generate_code(self, email: str) -> str:
        code = ''.join([str(secrets.randbelow(10)) for _ in range(6)])
        self._codes[email.lower()] = (code, time.time(), 0)
        return code

    def verify_code(self, email: str, code: str) -> Tuple[bool, str]:
        email_lower = email.lower()

        if email_lower not in self._codes:
            return False, "No verification code found. Please request a new one."

        stored_code, created_at, attempts = self._codes[email_lower]

        if time.time() - created_at > self._code_ttl:
            del self._codes[email_lower]
            return False, "Verification code expired. Please request a new one."

        if attempts >= self._max_attempts:
            del self._codes[email_lower]
            return False, "Too many failed attempts. Please request a new code."

        if code != stored_code:
            self._codes[email_lower] = (stored_code, created_at, attempts + 1)
            remaining = self._max_attempts - attempts - 1
            return False, f"Invalid code. {remaining} attempts remaining."

        del self._codes[email_lower]
        return True, ""

    def get_remaining_time(self, email: str) -> int:
        email_lower = email.lower()
        if email_lower not in self._codes:
            return 0
        _, created_at, _ = self._codes[email_lower]
        remaining = self._code_ttl - (time.time() - created_at)
        return max(0, int(remaining))

    def clear_expired(self):
        current_time = time.time()
        expired = [
            email for email, (_, created_at, _) in self._codes.items()
            if current_time - created_at > self._code_ttl
        ]
        for email in expired:
            del self._codes[email]


class RedisVerificationCodeStore:
    """Redis-backed store for verification codes. Survives restarts."""

    _PREFIX = "verify:"
    _MAX_ATTEMPTS = 5
    _CODE_TTL = 600

    def __init__(self, redis_client):
        self._r = redis_client

    def generate_code(self, email: str) -> str:
        code = ''.join([str(secrets.randbelow(10)) for _ in range(6)])
        key = f"{self._PREFIX}{email.lower()}"
        self._r.setex(key, self._CODE_TTL, json.dumps({"code": code, "attempts": 0}))
        return code

    def verify_code(self, email: str, code: str) -> Tuple[bool, str]:
        key = f"{self._PREFIX}{email.lower()}"
        raw = self._r.get(key)

        if not raw:
            return False, "No verification code found. Please request a new one."

        data = json.loads(raw)
        stored_code = data["code"]
        attempts = data["attempts"]

        if attempts >= self._MAX_ATTEMPTS:
            self._r.delete(key)
            return False, "Too many failed attempts. Please request a new code."

        if code != stored_code:
            data["attempts"] = attempts + 1
            ttl = self._r.ttl(key)
            if ttl > 0:
                self._r.setex(key, ttl, json.dumps(data))
            remaining = self._MAX_ATTEMPTS - attempts - 1
            return False, f"Invalid code. {remaining} attempts remaining."

        self._r.delete(key)
        return True, ""

    def get_remaining_time(self, email: str) -> int:
        key = f"{self._PREFIX}{email.lower()}"
        ttl = self._r.ttl(key)
        return max(0, ttl) if ttl else 0

    def clear_expired(self):
        pass  # Redis handles TTL-based expiration automatically


# =============================================================================
# TOKEN BLACKLIST STORAGE
# Uses Redis when available, falls back to in-memory
# =============================================================================

class TokenBlacklist:
    """In-memory store for blacklisted tokens."""

    def __init__(self):
        self._blacklist: Dict[str, float] = {}

    def add(self, jti: str, expires_at: float) -> None:
        self._blacklist[jti] = expires_at
        self._cleanup()

    def is_blacklisted(self, jti: str) -> bool:
        if jti not in self._blacklist:
            return False
        if time.time() > self._blacklist[jti]:
            del self._blacklist[jti]
            return False
        return True

    def _cleanup(self) -> None:
        current_time = time.time()
        expired = [
            jti for jti, exp in self._blacklist.items()
            if current_time > exp
        ]
        for jti in expired:
            del self._blacklist[jti]


class RedisTokenBlacklist:
    """Redis-backed token blacklist. Survives restarts."""

    _PREFIX = "blacklist:"

    def __init__(self, redis_client):
        self._r = redis_client

    def add(self, jti: str, expires_at: float) -> None:
        ttl = int(expires_at - time.time())
        if ttl > 0:
            self._r.setex(f"{self._PREFIX}{jti}", ttl, "1")

    def is_blacklisted(self, jti: str) -> bool:
        return bool(self._r.exists(f"{self._PREFIX}{jti}"))


# =============================================================================
# Global store instances — Redis if available, else in-memory
# =============================================================================

def _create_stores():
    r = _get_redis()
    if r:
        return RedisVerificationCodeStore(r), RedisTokenBlacklist(r)
    return VerificationCodeStore(), TokenBlacklist()


verification_store, token_blacklist = _create_stores()


# =============================================================================
# AUTH SERVICE
# =============================================================================

class AuthService:
    """Service for authentication operations."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_user_by_email(self, email: str) -> Optional[User]:
        """Get user by email."""
        result = await self.db.execute(select(User).where(User.email == email.lower()))
        return result.scalar_one_or_none()

    async def get_user_by_username(self, username: str) -> Optional[User]:
        """Get user by username."""
        result = await self.db.execute(select(User).where(User.username == username))
        return result.scalar_one_or_none()

    async def get_user_by_id(self, user_id: str) -> Optional[User]:
        """Get user by ID."""
        result = await self.db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()

    async def create_user(self, user_data: UserCreate) -> User:
        """Create a new user with password."""
        from app.models.user.token_account import UserTokenAccount
        from app.models.user.credit_account import UserCreditAccount
        from app.ai.pricing import FREE_TIER_CREDITS

        user = User(
            email=user_data.email.lower(),
            username=user_data.username,
            full_name=user_data.full_name,
            hashed_password=get_password_hash(user_data.password),
            is_active=True,
            is_verified=False,
        )
        self.db.add(user)
        await self.db.flush()  # Get user.id

        # Create token account for usage tracking
        account = UserTokenAccount(user_id=user.id)
        self.db.add(account)

        # Create credit account with free tier
        credit_account = UserCreditAccount(
            user_id=user.id,
            credit_balance=FREE_TIER_CREDITS,
            total_credits_granted=FREE_TIER_CREDITS,
        )
        self.db.add(credit_account)

        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def create_user_passwordless(self, email: str) -> User:
        """Create a new user without password (passwordless auth)."""
        from app.models.user.token_account import UserTokenAccount
        from app.models.user.credit_account import UserCreditAccount
        from app.ai.pricing import FREE_TIER_CREDITS

        # Generate a username from email
        email_local = email.split('@')[0].lower()
        base_username = ''.join(c for c in email_local if c.isalnum() or c in '_-')[:20]

        # Ensure username is unique
        username = base_username
        counter = 1
        while await self.get_user_by_username(username):
            username = f"{base_username}{counter}"
            counter += 1

        user = User(
            email=email.lower(),
            username=username,
            full_name=None,
            hashed_password=None,  # No password for passwordless users
            is_active=True,
            is_verified=True,  # Email verified through code
        )
        self.db.add(user)
        await self.db.flush()  # Get user.id

        # Create token account for usage tracking
        account = UserTokenAccount(user_id=user.id)
        self.db.add(account)

        # Create credit account with free tier
        credit_account = UserCreditAccount(
            user_id=user.id,
            credit_balance=FREE_TIER_CREDITS,
            total_credits_granted=FREE_TIER_CREDITS,
        )
        self.db.add(credit_account)

        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def authenticate_user(self, email: str, password: str) -> Optional[User]:
        """Authenticate user with email and password."""
        user = await self.get_user_by_email(email)
        if not user:
            return None
        if not user.hashed_password:
            return None  # Passwordless user
        if not verify_password(password, user.hashed_password):
            return None
        return user

    def create_tokens(self, user: User) -> dict:
        """Create access and refresh tokens for user."""
        token_data = {"sub": str(user.id), "email": user.email}
        access_token = create_access_token(token_data)
        refresh_token = create_refresh_token(token_data)
        return {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
        }

    async def refresh_tokens(self, refresh_token: str) -> Optional[dict]:
        """Refresh tokens using refresh token."""
        payload = decode_token(refresh_token)
        if not payload:
            return None
        if payload.get("type") != "refresh":
            return None

        user_id = payload.get("sub")
        if not user_id:
            return None

        user = await self.get_user_by_id(user_id)
        if not user or not user.is_active:
            return None

        return self.create_tokens(user)

    async def get_current_user_from_token(self, token: str) -> Optional[User]:
        """Get current user from access token."""
        payload = decode_token(token)
        if not payload:
            return None
        if payload.get("type") != "access":
            return None

        user_id = payload.get("sub")
        if not user_id:
            return None

        user = await self.get_user_by_id(user_id)
        if not user or not user.is_active:
            return None

        return user

    # =========================================================================
    # PASSWORDLESS AUTH METHODS
    # =========================================================================

    def generate_verification_code(self, email: str) -> str:
        """Generate and store a verification code for email."""
        return verification_store.generate_code(email)

    def verify_code(self, email: str, code: str) -> Tuple[bool, str]:
        """Verify a code for email."""
        return verification_store.verify_code(email, code)

    def get_code_remaining_time(self, email: str) -> int:
        """Get remaining time for a verification code."""
        return verification_store.get_remaining_time(email)

    async def authenticate_or_create_user(self, email: str) -> Tuple[User, bool, list]:
        """
        Get existing user or create new one for passwordless auth.
        Returns (user, is_new_user, resolved_invites).
        """
        user = await self.get_user_by_email(email)
        if user:
            # Mark as verified if not already
            if not user.is_verified:
                user.is_verified = True
                await self.db.commit()
                await self.db.refresh(user)
            # Resolve any pending invites for this email
            resolved = await self.resolve_pending_invites(user)
            return user, False, resolved

        # Create new user
        user = await self.create_user_passwordless(email)
        # Resolve any pending invites for this email
        resolved = await self.resolve_pending_invites(user)
        return user, True, resolved

    async def resolve_pending_invites(self, user: User) -> list:
        """
        Resolve pending plot collaborator invites for this user's email.

        For each pending invite (user_id IS NULL, email matches):
        - Set user_id to the user's ID

        Returns list of {"plot_name": ...}
        """
        from app.models.plot_collaborator import PlotCollaborator
        from app.models.plot import Plot

        result = await self.db.execute(
            select(PlotCollaborator).where(
                PlotCollaborator.email == user.email,
                PlotCollaborator.user_id.is_(None),
            )
        )
        pending = result.scalars().all()
        if not pending:
            return []

        resolved = []
        for invite in pending:
            invite.user_id = user.id

            # Look up the plot name
            plot_result = await self.db.execute(
                select(Plot.name).where(Plot.id == invite.plot_id)
            )
            plot_name = plot_result.scalar_one_or_none()
            if not plot_name:
                continue

            resolved.append({
                "plot_name": plot_name,
            })

        await self.db.commit()
        return resolved
