"""
Workspace Context Dependency
============================
Similar to Django's abstract model pattern - provides workspace context to all endpoints.

Usage in endpoints:
    @router.get("/plans")
    async def list_plans(
        workspace: WorkspaceContext = Depends(require_workspace),
    ):
        # workspace.workspace - the Workspace model
        # workspace.role - user's role in workspace
        # workspace.user - the authenticated user
        # workspace.can_write - helper for permission check
        plans = await get_plans_for_workspace(workspace.workspace_id)
        return plans

This ensures:
1. User is authenticated
2. Workspace exists
3. User has access to workspace
4. Role-based permissions are available
"""

from dataclasses import dataclass
from uuid import UUID

from fastapi import Depends, HTTPException, status, Path
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_active_user
from app.models.user import User, UserWorkspace
from app.models.workspace import Workspace
from app.models.enum import WorkspaceRole


# =============================================================================
# WORKSPACE CONTEXT - The main abstraction
# =============================================================================

@dataclass
class WorkspaceContext:
    """
    Workspace context injected into endpoints.
    Like Django's request.user but for workspace scope.
    """
    workspace: Workspace
    user: User
    role: WorkspaceRole
    db: AsyncSession

    @property
    def workspace_id(self) -> UUID:
        return self.workspace.id

    @property
    def workspace_slug(self) -> str:
        return self.workspace.slug

    @property
    def user_id(self) -> UUID:
        return self.user.id

    @property
    def can_write(self) -> bool:
        """Check if user has workspace-level write access (not a viewer)."""
        return self.role != WorkspaceRole.VIEWER

    @property
    def is_admin(self) -> bool:
        """Check if user is admin or owner."""
        return self.role in (WorkspaceRole.OWNER, WorkspaceRole.ADMIN)

    @property
    def is_owner(self) -> bool:
        """Check if user is workspace owner."""
        return self.role == WorkspaceRole.OWNER

    def require_write(self) -> None:
        """Raise 403 if user doesn't have write access."""
        if not self.can_write:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You don't have write access to this workspace",
            )

    def require_admin(self) -> None:
        """Raise 403 if user isn't admin or owner."""
        if not self.is_admin:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin access required",
            )

    def require_owner(self) -> None:
        """Raise 403 if user isn't owner."""
        if not self.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Owner access required",
            )


# =============================================================================
# DEPENDENCY FUNCTIONS
# =============================================================================

async def get_workspace_context(
    workspace_slug: str = Path(..., description="Workspace slug"),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceContext:
    """
    Get workspace context from URL slug.

    This is the main dependency for workspace-scoped endpoints.
    Validates:
    - Workspace exists
    - User has access to workspace
    - Returns workspace with user's role
    """
    # Query workspace and user's membership in one go
    result = await db.execute(
        select(Workspace, UserWorkspace.role)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(
            Workspace.slug == workspace_slug,
            UserWorkspace.user_id == user.id,
        )
    )
    row = result.first()

    if not row:
        # Check if workspace exists but user doesn't have access
        ws_check = await db.execute(
            select(Workspace).where(Workspace.slug == workspace_slug)
        )
        if ws_check.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You don't have access to this workspace",
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found",
        )

    workspace, role = row
    return WorkspaceContext(workspace=workspace, user=user, role=role, db=db)


# Alias for cleaner imports
require_workspace = get_workspace_context


# =============================================================================
# WORKSPACE-SCOPED RESOURCE HELPERS
# =============================================================================

async def get_user_workspaces(
    user: User,
    db: AsyncSession,
) -> list[tuple[Workspace, WorkspaceRole]]:
    """Get all workspaces user has access to with their roles."""
    result = await db.execute(
        select(Workspace, UserWorkspace.role)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(UserWorkspace.user_id == user.id)
        .order_by(UserWorkspace.created_at)
    )
    return result.all()


async def get_default_workspace(
    user: User,
    db: AsyncSession,
) -> WorkspaceContext:
    """
    Get user's default (first) workspace.
    Used when no workspace is specified.
    """
    result = await db.execute(
        select(Workspace, UserWorkspace.role)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(UserWorkspace.user_id == user.id)
        .order_by(UserWorkspace.created_at)
        .limit(1)
    )
    row = result.first()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No workspace found. Please create a workspace first.",
        )

    workspace, role = row
    return WorkspaceContext(workspace=workspace, user=user, role=role, db=db)
