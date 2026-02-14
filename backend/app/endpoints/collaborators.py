"""
Collaborator Endpoints
======================
Manage plan collaborators. Plan-first architecture — no workspace scope.
"""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.core.config import settings
from app.models.plan_collaborator import PlanCollaborator
from app.models.user import User
from app.endpoints.dependencies import PlanDep, PlanWriteDep, PlanCollaboratorWriteDep
from app.services.email import send_collaborator_invite
from app.schemas.plan_collaborator import (
    CollaboratorAdd,
    CollaboratorUpdate,
    CollaboratorResponse,
    CollaboratorUserInfo,
)

router = APIRouter()


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/plans/{plan_id}/collaborators", response_model=List[CollaboratorResponse])
async def list_collaborators(
    plan: PlanDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all collaborators for a plan."""
    result = await auth.db.execute(
        select(PlanCollaborator)
        .options(selectinload(PlanCollaborator.user))
        .where(PlanCollaborator.plan_id == plan.id)
        .order_by(PlanCollaborator.created_at)
    )
    collaborators = result.scalars().all()
    return [_collaborator_response(c) for c in collaborators]


@router.post("/plans/{plan_id}/collaborators", response_model=CollaboratorResponse, status_code=201)
async def add_collaborator(
    data: CollaboratorAdd,
    plan: PlanWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """
    Add a collaborator to a plan by email.

    Always succeeds (201) regardless of whether the email is registered.
    - Known user: resolved invite (user_id set)
    - Unknown email: pending invite (user_id NULL, resolved on signup/login)
    """
    email = data.email.lower()

    # Check duplicate by email
    result = await auth.db.execute(
        select(PlanCollaborator).where(
            PlanCollaborator.plan_id == plan.id,
            PlanCollaborator.email == email,
        )
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already a collaborator on this plan",
        )

    # Look up user
    result = await auth.db.execute(
        select(User).where(User.email == email)
    )
    user = result.scalar_one_or_none()

    if user:
        # Cannot add the plan creator
        if plan.created_by_id and user.id == plan.created_by_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot add the plan creator as a collaborator",
            )

        collaborator = PlanCollaborator(
            plan_id=plan.id,
            user_id=user.id,
            email=email,
            added_by_id=auth.user_id,
            role=data.role,
        )
    else:
        # Pending invite — user_id is NULL
        collaborator = PlanCollaborator(
            plan_id=plan.id,
            user_id=None,
            email=email,
            added_by_id=auth.user_id,
            role=data.role,
        )

    auth.db.add(collaborator)
    await auth.db.commit()
    await auth.db.refresh(collaborator)

    # Send invite email (fire-and-forget — never blocks the invite)
    try:
        inviter_name = auth.user.full_name or auth.user.email
        plan_url = f"{settings.FRONTEND_URL}/plans/{plan.id}"
        send_collaborator_invite(
            to_email=email,
            inviter_name=inviter_name,
            plan_name=plan.name,
            plan_url=plan_url,
        )
    except Exception:
        pass

    # Eagerly load user for response
    result = await auth.db.execute(
        select(PlanCollaborator)
        .options(selectinload(PlanCollaborator.user))
        .where(PlanCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return _collaborator_response(collaborator)


@router.patch("/plans/{plan_id}/collaborators/{collaborator_id}", response_model=CollaboratorResponse)
async def update_collaborator(
    data: CollaboratorUpdate,
    collaborator: PlanCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a collaborator's role."""
    collaborator.role = data.role
    await auth.db.commit()

    result = await auth.db.execute(
        select(PlanCollaborator)
        .options(selectinload(PlanCollaborator.user))
        .where(PlanCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return _collaborator_response(collaborator)


@router.delete("/plans/{plan_id}/collaborators/{collaborator_id}", status_code=204)
async def remove_collaborator(
    collaborator: PlanCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Remove a collaborator from a plan."""
    await auth.db.delete(collaborator)
    await auth.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def _collaborator_response(collab: PlanCollaborator) -> CollaboratorResponse:
    user_info = None
    if collab.user is not None:
        user_info = CollaboratorUserInfo(
            id=collab.user.id,
            email=collab.user.email,
            full_name=collab.user.full_name,
            avatar_url=collab.user.avatar_url,
        )
    return CollaboratorResponse(
        id=collab.id,
        plan_id=collab.plan_id,
        user_id=collab.user_id,
        email=collab.email or (collab.user.email if collab.user else ""),
        role=collab.role.value if hasattr(collab.role, 'value') else collab.role,
        added_by_id=collab.added_by_id,
        is_pending=collab.user_id is None,
        user=user_info,
        created_at=collab.created_at,
        updated_at=collab.updated_at,
    )
