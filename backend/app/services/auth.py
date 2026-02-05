"""Authentication service with passwordless support."""
import secrets
import time
from typing import Optional, Dict, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.schemas.user import UserCreate
from app.core.security import get_password_hash, verify_password, create_access_token, create_refresh_token, decode_token
from app.core.config import settings


# =============================================================================
# VERIFICATION CODE STORAGE
# In production, use Redis for distributed systems
# =============================================================================

class VerificationCodeStore:
    """In-memory store for verification codes. Use Redis in production."""

    def __init__(self):
        # {email: (code, created_at, attempts)}
        self._codes: Dict[str, Tuple[str, float, int]] = {}
        self._max_attempts = 5
        self._code_ttl = 600  # 10 minutes

    def generate_code(self, email: str) -> str:
        """Generate a 6-digit verification code."""
        code = ''.join([str(secrets.randbelow(10)) for _ in range(6)])
        self._codes[email.lower()] = (code, time.time(), 0)
        return code

    def verify_code(self, email: str, code: str) -> Tuple[bool, str]:
        """
        Verify code for email.
        Returns (success, error_message).
        """
        email_lower = email.lower()

        if email_lower not in self._codes:
            return False, "No verification code found. Please request a new one."

        stored_code, created_at, attempts = self._codes[email_lower]

        # Check if expired
        if time.time() - created_at > self._code_ttl:
            del self._codes[email_lower]
            return False, "Verification code expired. Please request a new one."

        # Check attempts
        if attempts >= self._max_attempts:
            del self._codes[email_lower]
            return False, "Too many failed attempts. Please request a new code."

        # Verify code
        if code != stored_code:
            self._codes[email_lower] = (stored_code, created_at, attempts + 1)
            remaining = self._max_attempts - attempts - 1
            return False, f"Invalid code. {remaining} attempts remaining."

        # Success - remove code
        del self._codes[email_lower]
        return True, ""

    def get_remaining_time(self, email: str) -> int:
        """Get remaining time before code expires."""
        email_lower = email.lower()
        if email_lower not in self._codes:
            return 0
        _, created_at, _ = self._codes[email_lower]
        remaining = self._code_ttl - (time.time() - created_at)
        return max(0, int(remaining))

    def clear_expired(self):
        """Clean up expired codes."""
        current_time = time.time()
        expired = [
            email for email, (_, created_at, _) in self._codes.items()
            if current_time - created_at > self._code_ttl
        ]
        for email in expired:
            del self._codes[email]


# Global store instance
verification_store = VerificationCodeStore()


# =============================================================================
# TOKEN BLACKLIST STORAGE
# In production, use Redis for distributed systems
# =============================================================================

class TokenBlacklist:
    """In-memory store for blacklisted tokens. Use Redis in production."""

    def __init__(self):
        # {jti: expiration_timestamp}
        self._blacklist: Dict[str, float] = {}

    def add(self, jti: str, expires_at: float) -> None:
        """Add a token's JTI to the blacklist.

        Args:
            jti: The unique token identifier
            expires_at: Unix timestamp when the token expires
        """
        self._blacklist[jti] = expires_at
        # Clean up expired entries periodically
        self._cleanup()

    def is_blacklisted(self, jti: str) -> bool:
        """Check if a JTI is blacklisted.

        Args:
            jti: The unique token identifier

        Returns:
            True if the token is blacklisted, False otherwise
        """
        if jti not in self._blacklist:
            return False

        # Check if the blacklist entry has expired
        if time.time() > self._blacklist[jti]:
            del self._blacklist[jti]
            return False

        return True

    def _cleanup(self) -> None:
        """Remove expired entries from the blacklist."""
        current_time = time.time()
        expired = [
            jti for jti, exp in self._blacklist.items()
            if current_time > exp
        ]
        for jti in expired:
            del self._blacklist[jti]


# Global blacklist instance
token_blacklist = TokenBlacklist()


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
        user = User(
            email=user_data.email.lower(),
            username=user_data.username,
            full_name=user_data.full_name,
            hashed_password=get_password_hash(user_data.password),
            is_active=True,
            is_verified=False,
        )
        self.db.add(user)
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def create_user_passwordless(self, email: str) -> User:
        """Create a new user without password (passwordless auth)."""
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

    async def authenticate_or_create_user(self, email: str) -> Tuple[User, bool]:
        """
        Get existing user or create new one for passwordless auth.
        Returns (user, is_new_user).
        """
        user = await self.get_user_by_email(email)
        if user:
            # Mark as verified if not already
            if not user.is_verified:
                user.is_verified = True
                await self.db.commit()
                await self.db.refresh(user)
            return user, False

        # Create new user
        user = await self.create_user_passwordless(email)
        return user, True
