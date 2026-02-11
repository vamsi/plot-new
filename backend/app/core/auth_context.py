"""
Auth Context Dependency
=======================
Simple replacement for WorkspaceContext — just user + db.
Plans are the primary object; no workspace scope required.

Usage in endpoints:
    @router.get("/plans")
    async def list_plans(
        auth: AuthContext = Depends(require_auth),
    ):
        # auth.user - the authenticated user
        # auth.user_id - user's UUID
        # auth.db - async db session
        plans = await get_plans_for_user(auth.user_id)
        return plans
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
