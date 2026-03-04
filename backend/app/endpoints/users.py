"""User routes."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_active_user
from app.core.auth_context import AuthContext, require_auth
from app.models.user import User
from app.schemas import UserResponse, UserProfileResponse, UserUpdate, OnboardingRequest, OnboardingResponse

router = APIRouter()


@router.get("/me", response_model=UserProfileResponse)
async def get_current_user_profile(
    auth: AuthContext = Depends(require_auth),
):
    """Get the current authenticated user's profile, including credit balance."""
    from app.services.credits import get_or_create_account

    account = await get_or_create_account(auth.db, auth.user_id)
    return UserProfileResponse(
        **UserResponse.model_validate(auth.user).model_dump(),
        credit_balance=account.credit_balance,
        plan_tier=account.plan_tier,
    )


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

    Sets the user's profile fields and marks them as onboarded.
    Plots are the primary object.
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

    await db.commit()
    await db.refresh(current_user)

    return OnboardingResponse(
        user=UserResponse.model_validate(current_user),
    )
