"""
Auth Context Dependency
=======================
Provides authenticated user + db session for all endpoints.
Plot-first architecture.

Usage in endpoints:
    @router.get("/plots")
    async def list_plots(
        auth: AuthContext = Depends(require_auth),
    ):
        # auth.user - the authenticated user
        # auth.user_id - user's UUID
        # auth.db - async db session
        plots = await get_plots_for_user(auth.user_id)
        return plots
"""

from dataclasses import dataclass
from uuid import UUID

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_active_user
from app.models.user import User


@dataclass
class AuthContext:
    """
    Auth context injected into endpoints.
    Provides the authenticated user and database session.
    """
    user: User
    db: AsyncSession

    @property
    def user_id(self) -> UUID:
        return self.user.id


async def require_auth(
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> AuthContext:
    return AuthContext(user=user, db=db)
