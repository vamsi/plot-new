"""User routes."""
import re
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_active_user
from app.models.user import User, UserWorkspace
from app.models.workspace import Workspace
from app.models.enum import WorkspaceRole
from app.schemas import UserResponse, UserUpdate, OnboardingRequest, OnboardingResponse, WorkspaceResponse

router = APIRouter()


def generate_slug(name: str) -> str:
    """Generate a URL-safe slug from a name."""
    slug = name.lower().strip()
    slug = re.sub(r'[^a-z0-9\s-]', '', slug)
    slug = re.sub(r'[\s_]+', '-', slug)
    slug = re.sub(r'-+', '-', slug)
    return slug[:50].strip('-')


@router.get("/me", response_model=UserResponse)
async def get_current_user_profile(
    current_user: User = Depends(get_current_active_user),
):
    """Get the current authenticated user's profile."""
    return current_user


@router.patch("/me", response_model=UserResponse)
async def update_current_user_profile(
    user_data: UserUpdate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """Update the current authenticated user's profile."""
    if user_data.full_name is not None:
        current_user.full_name = user_data.full_name
    if user_data.avatar_url is not None:
        current_user.avatar_url = user_data.avatar_url
    if user_data.username is not None:
        current_user.username = user_data.username

    await db.commit()
    await db.refresh(current_user)
    return current_user


@router.post("/onboarding", response_model=OnboardingResponse)
async def complete_onboarding(
    data: OnboardingRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Complete user onboarding.

    Creates the user's profile and first workspace in one call.
    """
    if current_user.is_onboarded:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User has already completed onboarding",
        )

    # Update user profile
    current_user.full_name = data.full_name
    current_user.role = data.role
    current_user.referral_source = data.referral_source
    current_user.company = data.company
    current_user.company_size = data.company_size
    current_user.use_case = data.use_case
    current_user.is_onboarded = True

    # Generate workspace slug
    base_slug = generate_slug(data.workspace_name)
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
        name=data.workspace_name,
        slug=slug,
        owner_id=current_user.id,
        settings={},
    )
    db.add(workspace)
    await db.flush()  # Get workspace ID

    # Add user as workspace owner/admin
    user_workspace = UserWorkspace(
        user_id=current_user.id,
        workspace_id=workspace.id,
        role=WorkspaceRole.OWNER,
    )
    db.add(user_workspace)

    await db.commit()
    await db.refresh(current_user)
    await db.refresh(workspace)

    return OnboardingResponse(
        user=UserResponse.model_validate(current_user),
        workspace=WorkspaceResponse.model_validate(workspace),
    )
