"""
Space Endpoints
===============
Manage spaces, sections, plot membership, and collaborators.
"""

import logging
import re
import uuid as _uuid
from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import select, func, or_
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.space import Space
from app.models.space_section import SpaceSection
from app.models.space_plot import SpacePlot
from app.models.space_collaborator import SpaceCollaborator
from app.models.space_favorite import SpaceFavorite
from app.models.plot import Plot
from app.models.user import User
from app.endpoints.dependencies import (
    SpaceDep,
    SpaceWriteDep,
    SpaceSectionWriteDep,
    SpaceCollaboratorWriteDep,
    _plot_access_filter,
)
from app.schemas.space import (
    SpaceCreate,
    SpaceUpdate,
    SpaceResponse,
    SpaceListResponse,
    SectionCreate,
    SectionUpdate,
    SectionReorderRequest,
    SpaceSectionResponse,
    SpacePlotAdd,
    SpacePlotMove,
    SpacePlotResponse,
    SpaceCollaboratorAdd,
    SpaceCollaboratorUpdate,
    SpaceCollaboratorResponse,
    SpaceCollaboratorUserInfo,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# =============================================================================
# SLUG HELPERS
# =============================================================================

def _slugify(name: str) -> str:
    """Create a URL-friendly slug from a name."""
    slug = name.lower().strip()
    slug = re.sub(r'[^\w\s-]', '', slug)
    slug = re.sub(r'[\s_]+', '-', slug)
    slug = re.sub(r'-+', '-', slug).strip('-')
    return slug[:100] or 'space'


async def _unique_slug(
    db, base_slug: str, user_id: UUID, exclude_id: UUID | None = None
) -> str:
    """Ensure slug is unique per user by appending a number if needed."""
    slug = base_slug
    counter = 1
    for _ in range(100):
        query = select(func.count()).select_from(Space).where(
            Space.slug == slug,
            Space.created_by_id == user_id,
        )
        if exclude_id:
            query = query.where(Space.id != exclude_id)
        result = await db.execute(query)
        if result.scalar() == 0:
            return slug
        slug = f"{base_slug[:95]}-{counter}"
        counter += 1
    # Fallback: append UUID fragment to guarantee uniqueness
    return f"{base_slug[:80]}-{_uuid.uuid4().hex[:8]}"


# =============================================================================
# SPACE CRUD
# =============================================================================

@router.get("/spaces", response_model=List[SpaceListResponse])
async def list_spaces(
    auth: AuthContext = Depends(require_auth),
):
    """List all spaces the user owns or collaborates on."""
    result = await auth.db.execute(
        select(Space)
        .where(or_(
            Space.created_by_id == auth.user_id,
            Space.id.in_(
                select(SpaceCollaborator.space_id)
                .where(SpaceCollaborator.user_id == auth.user_id)
            ),
        ))
        .order_by(Space.created_at.desc())
    )
    spaces = result.scalars().all()

    if not spaces:
        return []

    space_ids = [s.id for s in spaces]

    # Batch count plots
    plot_counts_result = await auth.db.execute(
        select(SpacePlot.space_id, func.count())
        .where(SpacePlot.space_id.in_(space_ids))
        .group_by(SpacePlot.space_id)
    )
    plot_counts = dict(plot_counts_result.all())

    # Batch count collaborators
    collab_counts_result = await auth.db.execute(
        select(SpaceCollaborator.space_id, func.count())
        .where(SpaceCollaborator.space_id.in_(space_ids))
        .group_by(SpaceCollaborator.space_id)
    )
    collab_counts = dict(collab_counts_result.all())

    # Batch check favorites for this user
    fav_result = await auth.db.execute(
        select(SpaceFavorite.space_id)
        .where(SpaceFavorite.user_id == auth.user_id, SpaceFavorite.space_id.in_(space_ids))
    )
    fav_space_ids = set(fav_result.scalars().all())

    return [
        SpaceListResponse(
            id=space.id,
            name=space.name,
            slug=space.slug,
            description=space.description,
            icon=space.icon,
            cover_image_url=space.cover_image_url,
            is_favorite=space.id in fav_space_ids,
            created_by_id=space.created_by_id,
            plot_count=plot_counts.get(space.id, 0),
            collaborator_count=collab_counts.get(space.id, 0),
            created_at=space.created_at,
            updated_at=space.updated_at,
        )
        for space in spaces
    ]


@router.post("/spaces", response_model=SpaceResponse, status_code=201)
async def create_space(
    data: SpaceCreate,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new space."""
    slug = await _unique_slug(auth.db, _slugify(data.name), auth.user_id)
    space = Space(
        name=data.name,
        slug=slug,
        description=data.description,
        icon=data.icon,
        created_by_id=auth.user_id,
    )
    auth.db.add(space)
    await auth.db.commit()
    await auth.db.refresh(space)
    return await _space_to_response(auth.db, space, auth.user_id)


@router.get("/spaces/{space_id}", response_model=SpaceResponse)
async def get_space(
    space: SpaceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get a space with its sections and plots."""
    return await _space_to_response(auth.db, space, auth.user_id)


@router.patch("/spaces/{space_id}", response_model=SpaceResponse)
async def update_space(
    data: SpaceUpdate,
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a space."""
    for field, value in data.model_dump(exclude_unset=True).items():
        if field == 'name' and value is not None:
            setattr(space, field, value)
            space.slug = await _unique_slug(
                auth.db, _slugify(value), auth.user_id, exclude_id=space.id
            )
        else:
            setattr(space, field, value)
    await auth.db.commit()
    await auth.db.refresh(space)
    return await _space_to_response(auth.db, space, auth.user_id)


@router.delete("/spaces/{space_id}", status_code=204)
async def delete_space(
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a space (owner only). Plots are NOT deleted, just unlinked."""
    if space.created_by_id != auth.user_id:
        raise HTTPException(status_code=403, detail="Only the space owner can delete it")
    await auth.db.delete(space)
    await auth.db.commit()


@router.post("/spaces/{space_id}/favorite", response_model=SpaceResponse)
async def toggle_space_favorite(
    space: SpaceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Toggle favorite status of a space (per-user)."""
    result = await auth.db.execute(
        select(SpaceFavorite).where(
            SpaceFavorite.space_id == space.id,
            SpaceFavorite.user_id == auth.user_id,
        )
    )
    existing = result.scalar_one_or_none()
    if existing:
        await auth.db.delete(existing)
    else:
        auth.db.add(SpaceFavorite(space_id=space.id, user_id=auth.user_id))
    await auth.db.commit()
    return await _space_to_response(auth.db, space, auth.user_id)


# =============================================================================
# SECTION CRUD
# =============================================================================

@router.post("/spaces/{space_id}/sections", response_model=SpaceSectionResponse, status_code=201)
async def create_section(
    data: SectionCreate,
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new section within a space."""
    # Auto-set position if not provided
    position = data.position
    if position is None:
        result = await auth.db.execute(
            select(func.coalesce(func.max(SpaceSection.position), -1) + 1)
            .where(SpaceSection.space_id == space.id)
        )
        position = result.scalar()

    section = SpaceSection(
        name=data.name,
        position=position,
        space_id=space.id,
    )
    auth.db.add(section)
    await auth.db.commit()
    await auth.db.refresh(section)
    return SpaceSectionResponse(
        id=section.id,
        name=section.name,
        position=section.position,
        space_id=section.space_id,
        plots=[],
        created_at=section.created_at,
        updated_at=section.updated_at,
    )


@router.post("/spaces/{space_id}/sections/reorder")
async def reorder_sections(
    data: SectionReorderRequest,
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Reorder sections within a space."""
    for item in data.sections:
        result = await auth.db.execute(
            select(SpaceSection).where(
                SpaceSection.id == item.id,
                SpaceSection.space_id == space.id,
            )
        )
        section = result.scalar_one_or_none()
        if section:
            section.position = item.position
    await auth.db.commit()
    return {"ok": True}


@router.patch("/sections/{section_id}", response_model=SpaceSectionResponse)
async def update_section(
    data: SectionUpdate,
    section: SpaceSectionWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a section."""
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(section, field, value)
    await auth.db.commit()
    await auth.db.refresh(section)

    # Load section plots
    plots_result = await auth.db.execute(
        select(SpacePlot, Plot)
        .join(Plot, SpacePlot.plot_id == Plot.id)
        .where(SpacePlot.section_id == section.id)
        .order_by(SpacePlot.position)
    )
    plots = [_space_plot_to_response(sp, plot) for sp, plot in plots_result.all()]

    return SpaceSectionResponse(
        id=section.id,
        name=section.name,
        position=section.position,
        space_id=section.space_id,
        plots=plots,
        created_at=section.created_at,
        updated_at=section.updated_at,
    )


@router.delete("/sections/{section_id}", status_code=204)
async def delete_section(
    section: SpaceSectionWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete a section. Plots in this section become unsectioned (ON DELETE SET NULL)."""
    await auth.db.delete(section)
    await auth.db.commit()


# =============================================================================
# PLOT MEMBERSHIP
# =============================================================================

@router.post("/spaces/{space_id}/plots", response_model=SpacePlotResponse, status_code=201)
async def add_plot_to_space(
    data: SpacePlotAdd,
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Add a plot to a space. User must have access to the plot."""
    # Verify user has access to the plot
    result = await auth.db.execute(
        select(Plot).where(
            Plot.id == data.plot_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    plot = result.scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    # Check duplicate
    result = await auth.db.execute(
        select(SpacePlot).where(
            SpacePlot.space_id == space.id,
            SpacePlot.plot_id == data.plot_id,
        )
    )
    if result.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Plot is already in this space")

    # Validate section belongs to this space if provided
    if data.section_id:
        result = await auth.db.execute(
            select(SpaceSection).where(
                SpaceSection.id == data.section_id,
                SpaceSection.space_id == space.id,
            )
        )
        if not result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Section not found in this space")

    space_plot = SpacePlot(
        space_id=space.id,
        plot_id=data.plot_id,
        section_id=data.section_id,
        position=data.position or 0,
    )
    auth.db.add(space_plot)
    await auth.db.commit()
    await auth.db.refresh(space_plot)
    return _space_plot_to_response(space_plot, plot)


@router.patch("/spaces/{space_id}/plots/{plot_id}", response_model=SpacePlotResponse)
async def move_plot_in_space(
    data: SpacePlotMove,
    space: SpaceWriteDep,
    plot_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Move a plot within a space (change section/position)."""
    result = await auth.db.execute(
        select(SpacePlot)
        .where(SpacePlot.space_id == space.id, SpacePlot.plot_id == plot_id)
    )
    space_plot = result.scalar_one_or_none()
    if not space_plot:
        raise HTTPException(status_code=404, detail="Plot not found in this space")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(space_plot, field, value)
    await auth.db.commit()
    await auth.db.refresh(space_plot)

    # Load plot details
    result = await auth.db.execute(select(Plot).where(Plot.id == plot_id))
    plot = result.scalar_one()
    return _space_plot_to_response(space_plot, plot)


@router.delete("/spaces/{space_id}/plots/{plot_id}", status_code=204)
async def remove_plot_from_space(
    space: SpaceWriteDep,
    plot_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Remove a plot from a space. The plot itself is NOT deleted."""
    result = await auth.db.execute(
        select(SpacePlot)
        .where(SpacePlot.space_id == space.id, SpacePlot.plot_id == plot_id)
    )
    space_plot = result.scalar_one_or_none()
    if not space_plot:
        raise HTTPException(status_code=404, detail="Plot not found in this space")
    await auth.db.delete(space_plot)
    await auth.db.commit()


# =============================================================================
# COLLABORATORS
# =============================================================================

@router.get("/spaces/{space_id}/collaborators", response_model=List[SpaceCollaboratorResponse])
async def list_space_collaborators(
    space: SpaceDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all collaborators for a space."""
    result = await auth.db.execute(
        select(SpaceCollaborator)
        .options(selectinload(SpaceCollaborator.user))
        .where(SpaceCollaborator.space_id == space.id)
        .order_by(SpaceCollaborator.created_at)
    )
    collaborators = result.scalars().all()
    return [_space_collab_to_response(c) for c in collaborators]


@router.post("/spaces/{space_id}/collaborators", response_model=SpaceCollaboratorResponse, status_code=201)
async def add_space_collaborator(
    data: SpaceCollaboratorAdd,
    space: SpaceWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Add a collaborator to a space by email."""
    email = data.email.lower()

    # Check duplicate
    result = await auth.db.execute(
        select(SpaceCollaborator).where(
            SpaceCollaborator.space_id == space.id,
            SpaceCollaborator.email == email,
        )
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already a collaborator on this space",
        )

    # Look up user
    result = await auth.db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()

    if user and space.created_by_id and user.id == space.created_by_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot add the space creator as a collaborator",
        )

    collaborator = SpaceCollaborator(
        space_id=space.id,
        user_id=user.id if user else None,
        email=email,
        added_by_id=auth.user_id,
        role=data.role,
    )
    auth.db.add(collaborator)
    await auth.db.commit()
    await auth.db.refresh(collaborator)

    # Reload with user
    result = await auth.db.execute(
        select(SpaceCollaborator)
        .options(selectinload(SpaceCollaborator.user))
        .where(SpaceCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return _space_collab_to_response(collaborator)


@router.patch("/spaces/{space_id}/collaborators/{collaborator_id}", response_model=SpaceCollaboratorResponse)
async def update_space_collaborator(
    data: SpaceCollaboratorUpdate,
    collaborator: SpaceCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a space collaborator's role."""
    collaborator.role = data.role
    await auth.db.commit()

    result = await auth.db.execute(
        select(SpaceCollaborator)
        .options(selectinload(SpaceCollaborator.user))
        .where(SpaceCollaborator.id == collaborator.id)
    )
    collaborator = result.scalar_one()
    return _space_collab_to_response(collaborator)


@router.delete("/spaces/{space_id}/collaborators/{collaborator_id}", status_code=204)
async def remove_space_collaborator(
    collaborator: SpaceCollaboratorWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Remove a collaborator from a space."""
    await auth.db.delete(collaborator)
    await auth.db.commit()


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def _space_plot_to_response(sp: SpacePlot, plot: Plot) -> SpacePlotResponse:
    return SpacePlotResponse(
        id=sp.id,
        plot_id=sp.plot_id,
        section_id=sp.section_id,
        position=sp.position,
        name=plot.name,
        slug=plot.slug,
        key=plot.key,
        description=plot.description,
        icon=plot.icon,
        total_tasks=plot.total_tasks or 0,
        completed_tasks=plot.completed_tasks or 0,
        created_at=plot.created_at,
        updated_at=plot.updated_at,
    )


def _space_collab_to_response(collab: SpaceCollaborator) -> SpaceCollaboratorResponse:
    user_info = None
    if collab.user is not None:
        user_info = SpaceCollaboratorUserInfo(
            id=collab.user.id,
            email=collab.user.email,
            full_name=collab.user.full_name,
            avatar_url=collab.user.avatar_url,
        )
    return SpaceCollaboratorResponse(
        id=collab.id,
        space_id=collab.space_id,
        user_id=collab.user_id,
        email=collab.email or (collab.user.email if collab.user else ""),
        role=collab.role.value,
        added_by_id=collab.added_by_id,
        is_pending=collab.user_id is None,
        user=user_info,
        created_at=collab.created_at,
        updated_at=collab.updated_at,
    )


async def _space_to_response(db, space: Space, user_id: UUID) -> SpaceResponse:
    """Build full space response with sections, plots, and counts."""
    # Load sections
    sections_result = await db.execute(
        select(SpaceSection)
        .where(SpaceSection.space_id == space.id)
        .order_by(SpaceSection.position)
    )
    sections = sections_result.scalars().all()

    # Load ALL space_plots + plots in one query (avoids N+1 per section)
    all_plots_result = await db.execute(
        select(SpacePlot, Plot)
        .join(Plot, SpacePlot.plot_id == Plot.id)
        .where(SpacePlot.space_id == space.id)
        .order_by(SpacePlot.position)
    )
    all_plot_rows = all_plots_result.all()

    # Group by section_id
    section_plots: dict = {}
    for sp, plot in all_plot_rows:
        section_plots.setdefault(sp.section_id, []).append(
            _space_plot_to_response(sp, plot)
        )

    section_responses = [
        SpaceSectionResponse(
            id=section.id,
            name=section.name,
            position=section.position,
            space_id=section.space_id,
            plots=section_plots.get(section.id, []),
            created_at=section.created_at,
            updated_at=section.updated_at,
        )
        for section in sections
    ]

    unsectioned_plots = section_plots.get(None, [])

    # Collaborator count
    collab_count_result = await db.execute(
        select(func.count()).select_from(SpaceCollaborator)
        .where(SpaceCollaborator.space_id == space.id)
    )

    # Per-user favorite check
    fav_result = await db.execute(
        select(SpaceFavorite.id).where(
            SpaceFavorite.space_id == space.id,
            SpaceFavorite.user_id == user_id,
        )
    )
    is_favorite = fav_result.scalar_one_or_none() is not None

    # Creator info
    creator = None
    if space.created_by_id:
        creator_result = await db.execute(select(User).where(User.id == space.created_by_id))
        creator = creator_result.scalar_one_or_none()

    return SpaceResponse(
        id=space.id,
        name=space.name,
        slug=space.slug,
        description=space.description,
        icon=space.icon,
        cover_image_url=space.cover_image_url,
        is_favorite=is_favorite,
        settings=space.settings,
        created_by_id=space.created_by_id,
        created_by_name=creator.full_name if creator else None,
        created_by_avatar_url=creator.avatar_url if creator else None,
        sections=section_responses,
        unsectioned_plots=unsectioned_plots,
        collaborator_count=collab_count_result.scalar() or 0,
        plot_count=len(all_plot_rows),
        created_at=space.created_at,
        updated_at=space.updated_at,
    )
