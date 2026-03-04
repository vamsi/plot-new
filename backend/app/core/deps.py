"""Dependencies for FastAPI endpoints."""
from typing import Optional
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.user import User
from app.services.auth import AuthService

# HTTP Bearer token security scheme
security = HTTPBearer(auto_error=False)


_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _extract_token(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials],
) -> Optional[str]:
    """Extract JWT token from httpOnly cookie first, then Bearer header.

    When auth comes from a cookie, state-changing methods require the
    ``X-Requested-With`` header as CSRF defense-in-depth (HTML forms
    and cross-origin simple requests cannot set custom headers).
    """
    # 1. Try httpOnly cookie
    token = request.cookies.get(settings.ACCESS_COOKIE_NAME)
    if token:
        if request.method in _UNSAFE_METHODS:
            if not request.headers.get("x-requested-with"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="CSRF validation failed",
                )
        return token

    # 2. Fallback to Bearer header (for API clients, curl, etc.)
    if credentials:
        return credentials.credentials

    return None


async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Get the current authenticated user.
    Raises HTTPException if not authenticated.
    """
    token = _extract_token(request, credentials)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    auth_service = AuthService(db)
    user = await auth_service.get_current_user_from_token(token)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


async def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> Optional[User]:
    """
    Get the current user if authenticated, None otherwise.
    Does not raise an exception for unauthenticated requests.
    """
    token = _extract_token(request, credentials)
    if not token:
        return None

    auth_service = AuthService(db)
    return await auth_service.get_current_user_from_token(token)


async def get_current_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    """
    Get the current active user.
    Raises HTTPException if user is not active.
    """
    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user",
        )
    return current_user
