"""
Workspace routes (legacy).

These endpoints predate the plot-first migration. They still work but
are not used by the current frontend. When the Spaces feature is built,
create a new `Space` model with a `space_plot` join table instead of
reusing this code.
"""
import re
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_active_user
from app.models.user import User, UserWorkspace
from app.models.workspace import Workspace
from app.models.plot import Plot
from app.models.enum import WorkspaceRole
from app.schemas import (
    WorkspaceCreate,
    WorkspaceUpdate,
    WorkspaceResponse,
    WorkspaceListResponse,
)

router = APIRouter()


def generate_slug(name: str) -> str:
    """Generate a URL-safe slug from a name."""
    slug = name.lower().strip()
    slug = re.sub(r'[^a-z0-9\s-]', '', slug)
    slug = re.sub(r'[\s_]+', '-', slug)
    slug = re.sub(r'-+', '-', slug)
    return slug[:50].strip('-')


@router.get("", response_model=List[WorkspaceListResponse])
async def list_workspaces(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """List all workspaces for the current user."""
    # Get workspaces where user is a member
    result = await db.execute(
        select(Workspace, func.count(Plot.id).label('plot_count'))
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .outerjoin(Plot, Workspace.id == Plot.workspace_id)
        .where(UserWorkspace.user_id == current_user.id)
        .group_by(Workspace.id)
        .order_by(Workspace.created_at.desc())
    )

    workspaces = []
    for row in result.all():
        workspace = row[0]
        plot_count = row[1]
        workspaces.append(WorkspaceListResponse(
            id=workspace.id,
            name=workspace.name,
            slug=workspace.slug,
            description=workspace.description,
            logo_url=workspace.logo_url,
            is_public=workspace.is_public,
            plot_count=plot_count,
            created_at=workspace.created_at,
            updated_at=workspace.updated_at,
        ))

    return workspaces


@router.post("", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    data: WorkspaceCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new workspace."""
    # Generate slug if not provided or use the provided one
    base_slug = data.slug if data.slug else generate_slug(data.name)
    slug = base_slug

    # Ensure slug is unique
    counter = 1
    while True:
        result = await db.execute(select(Workspace).where(Workspace.slug == slug))
        if not result.scalar_one_or_none():
            break
        slug = f"{base_slug}-{counter}"
        counter += 1

    # Create workspace
    workspace = Workspace(
        name=data.name,
        slug=slug,
        description=data.description,
        is_public=data.is_public,
        owner_id=current_user.id,
        settings={},
    )
    db.add(workspace)
    await db.flush()

    # Add user as owner
    user_workspace = UserWorkspace(
        user_id=current_user.id,
        workspace_id=workspace.id,
        role=WorkspaceRole.OWNER,
    )
    db.add(user_workspace)

    await db.commit()
    await db.refresh(workspace)

    return workspace


@router.get("/{workspace_slug}", response_model=WorkspaceResponse)
async def get_workspace(
    workspace_slug: str,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """Get workspace by slug."""
    # Check user has access
    result = await db.execute(
        select(Workspace)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(
            Workspace.slug == workspace_slug,
            UserWorkspace.user_id == current_user.id,
        )
    )
    workspace = result.scalar_one_or_none()

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found",
        )

    return workspace


@router.patch("/{workspace_slug}", response_model=WorkspaceResponse)
async def update_workspace(
    workspace_slug: str,
    data: WorkspaceUpdate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a workspace."""
    # Check user has admin/owner access
    result = await db.execute(
        select(Workspace, UserWorkspace.role)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(
            Workspace.slug == workspace_slug,
            UserWorkspace.user_id == current_user.id,
        )
    )
    row = result.first()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found",
        )

    workspace, role = row
    if role not in [WorkspaceRole.OWNER, WorkspaceRole.ADMIN]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to update this workspace",
        )

    # Update fields
    if data.name is not None:
        workspace.name = data.name
    if data.description is not None:
        workspace.description = data.description
    if data.logo_url is not None:
        workspace.logo_url = data.logo_url
    if data.is_public is not None:
        workspace.is_public = data.is_public
    if data.settings is not None:
        workspace.settings = data.settings

    await db.commit()
    await db.refresh(workspace)

    return workspace


@router.delete("/{workspace_slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workspace(
    workspace_slug: str,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a workspace."""
    # Check user is owner
    result = await db.execute(
        select(Workspace, UserWorkspace.role)
        .join(UserWorkspace, Workspace.id == UserWorkspace.workspace_id)
        .where(
            Workspace.slug == workspace_slug,
            UserWorkspace.user_id == current_user.id,
        )
    )
    row = result.first()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found",
        )

    workspace, role = row
    if role != WorkspaceRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner can delete a workspace",
        )

    await db.delete(workspace)
    await db.commit()
