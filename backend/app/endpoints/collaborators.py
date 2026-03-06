"""
Collaborator Endpoints
======================
Manage plot collaborators. Plot-first architecture.
"""

import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.core.config import settings
from app.models.plot_collaborator import PlotCollaborator
from app.models.user import User
from app.endpoints.dependencies import PlotDep, PlotWriteDep, PlotCollaboratorWriteDep
from app.services.email import send_collaborator_invite
from app.services.events import emit_event
from app.schemas.plot_collaborator import (
    CollaboratorAdd,
    CollaboratorUpdate,
    CollaboratorResponse,
    CollaboratorUserInfo,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("/plots/{plot_id}/collaborators", response_model=List[CollaboratorResponse])
async def list_collaborators(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all collaborators for a plot."""
    result = await auth.db.execute(
        select(PlotCollaborator)
        .options(selectinload(PlotCollaborator.user))
        .where(PlotCollaborator.plot_id == plot.id)
        .order_by(PlotCollaborator.created_at)
    )
    collaborators = result.scalars().all()
    return [collaborator_to_response(c) for c in collaborators]


@router.post("/plots/{plot_id}/collaborators", response_model=CollaboratorResponse, status_code=201)
async def add_collaborator(
    data: CollaboratorAdd,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """
    Add a collaborator to a plot by email.

    Always succeeds (201) regardless of whether the email is registered.
    - Known user: resolved invite (user_id set)
    - Unknown email: pending invite (user_id NULL, resolved on signup/login)
    """
    email = data.email.lower()

    # Check duplicate by email
    result = await auth.db.execute(
        select(PlotCollaborator).where(
            PlotCollaborator.plot_id == plot.id,
            PlotCollaborator.email == email,
        )
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already a collaborator on this plot",
        )

    # Look up user
    result = await auth.db.execute(
        select(User).where(User.email == email)
    )
    user = result.scalar_one_or_none()

    if user:
        # Cannot add the plot creator
        if plot.created_by_id and user.id == plot.created_by_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot add the plot creator as a collaborator",
            )

        collaborator = PlotCollaborator(
            plot_id=plot.id,
            user_id=user.id,
            email=email,
            added_by_id=auth.user_id,
            role=data.role,
        )
    else:
        # Pending invite — user_id is NULL
        collaborator = PlotCollaborator(
            plot_id=plot.id,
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
        plot_url = f"{settings.FRONTEND_URL}/plots/{plot.id}"
        send_collaborator_invite(
            to_email=email,
            inviter_name=inviter_name,
            plot_name=plot.name,
            plot_url=plot_url,
        )
    except Exception:
        logger.exception("Failed to send invite email to %s", email)

    # Emit domain event for notification dispatch
    await emit_event(
        auth.db,
        event_type="collaborator.added",
        plot_id=plot.id,
        user_id=auth.user_id,
        payload={
            "email": email,
            "role": data.role.value if hasattr(data.role, 'value') else data.role,
            "user_id": str(user.id) if user else None,
            "plot_name": plot.name,
        },
    )

    # Eagerly load user for response
    result = await auth.db.execute(
        select(PlotCollaborator)
        .options(selectinload(PlotCollaborator.user))
        .where(PlotCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return collaborator_to_response(collaborator)


@router.patch("/plots/{plot_id}/collaborators/{collaborator_id}", response_model=CollaboratorResponse)
async def update_collaborator(
    data: CollaboratorUpdate,
    collaborator: PlotCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a collaborator's role."""
    collaborator.role = data.role
    await auth.db.commit()

    result = await auth.db.execute(
        select(PlotCollaborator)
        .options(selectinload(PlotCollaborator.user))
        .where(PlotCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return collaborator_to_response(collaborator)


@router.delete("/plots/{plot_id}/collaborators/{collaborator_id}", status_code=204)
async def remove_collaborator(
    collaborator: PlotCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Remove a collaborator from a plot."""
    await auth.db.delete(collaborator)
    await auth.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def collaborator_to_response(collab: PlotCollaborator) -> CollaboratorResponse:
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
        plot_id=collab.plot_id,
        user_id=collab.user_id,
        email=collab.email or (collab.user.email if collab.user else ""),
        role=collab.role.value if hasattr(collab.role, 'value') else collab.role,
        added_by_id=collab.added_by_id,
        is_pending=collab.user_id is None,
        user=user_info,
        created_at=collab.created_at,
        updated_at=collab.updated_at,
    )
