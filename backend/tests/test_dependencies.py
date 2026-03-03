"""Unit tests for access filter functions in app.endpoints.dependencies."""
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from app.endpoints.dependencies import _plot_access_filter, _plot_write_filter


# =============================================================================
# Fixtures specific to dependency tests
# =============================================================================


@pytest_asyncio.fixture
async def owner(db: AsyncSession) -> User:
    """User who owns plots."""
    user = User(
        id=uuid.uuid4(),
        email=f"owner-{uuid.uuid4().hex[:8]}@example.com",
        username=f"owner-{uuid.uuid4().hex[:8]}",
        full_name="Owner",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest_asyncio.fixture
async def stranger(db: AsyncSession) -> User:
    """User with no relationship to any plot."""
    user = User(
        id=uuid.uuid4(),
        email=f"stranger-{uuid.uuid4().hex[:8]}@example.com",
        username=f"stranger-{uuid.uuid4().hex[:8]}",
        full_name="Stranger",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest_asyncio.fixture
async def editor_user(db: AsyncSession) -> User:
    """User who will be an EDITOR collaborator."""
    user = User(
        id=uuid.uuid4(),
        email=f"editor-{uuid.uuid4().hex[:8]}@example.com",
        username=f"editor-{uuid.uuid4().hex[:8]}",
        full_name="Editor",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest_asyncio.fixture
async def viewer_user(db: AsyncSession) -> User:
    """User who will be a VIEWER collaborator."""
    user = User(
        id=uuid.uuid4(),
        email=f"viewer-{uuid.uuid4().hex[:8]}@example.com",
        username=f"viewer-{uuid.uuid4().hex[:8]}",
        full_name="Viewer",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest_asyncio.fixture
async def owned_plot(db: AsyncSession, owner: User) -> Plot:
    """A plot owned by `owner`."""
    plot = Plot(
        id=uuid.uuid4(),
        name="Owner's Plot",
        slug=str(uuid.uuid4()),
        key=f"OP{uuid.uuid4().hex[:3].upper()}",
        created_by_id=owner.id,
        is_public=False,
        is_template=False,
        total_tasks=0,
        completed_tasks=0,
    )
    db.add(plot)
    await db.commit()
    await db.refresh(plot)
    return plot


# =============================================================================
# Helper: query Plot with a given filter applied
# =============================================================================


async def _plots_visible(db: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    """Return IDs of plots visible to a user via _plot_access_filter."""
    result = await db.execute(
        select(Plot.id).where(*_plot_access_filter(user_id))
    )
    return [row[0] for row in result.all()]


async def _plots_writable(db: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    """Return IDs of plots writable by a user via _plot_write_filter."""
    result = await db.execute(
        select(Plot.id).where(*_plot_write_filter(user_id))
    )
    return [row[0] for row in result.all()]


# =============================================================================
# _plot_access_filter tests
# =============================================================================


class TestPlotAccessFilter:
    """Tests for _plot_access_filter (read access)."""

    async def test_owner_has_access(
        self, db: AsyncSession, owner: User, owned_plot: Plot
    ):
        """The plot creator has read access."""
        visible = await _plots_visible(db, owner.id)
        assert owned_plot.id in visible

    async def test_stranger_no_access(
        self, db: AsyncSession, stranger: User, owned_plot: Plot
    ):
        """A stranger has no read access to a private plot."""
        visible = await _plots_visible(db, stranger.id)
        assert owned_plot.id not in visible

    async def test_editor_collaborator_has_access(
        self, db: AsyncSession, editor_user: User, owned_plot: Plot
    ):
        """An EDITOR collaborator has read access."""
        collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=owned_plot.id,
            user_id=editor_user.id,
            email=editor_user.email,
            role=CollaboratorRole.EDITOR,
        )
        db.add(collab)
        await db.commit()

        visible = await _plots_visible(db, editor_user.id)
        assert owned_plot.id in visible

    async def test_viewer_collaborator_has_access(
        self, db: AsyncSession, viewer_user: User, owned_plot: Plot
    ):
        """A VIEWER collaborator has read access."""
        collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=owned_plot.id,
            user_id=viewer_user.id,
            email=viewer_user.email,
            role=CollaboratorRole.VIEWER,
        )
        db.add(collab)
        await db.commit()

        visible = await _plots_visible(db, viewer_user.id)
        assert owned_plot.id in visible


# =============================================================================
# _plot_write_filter tests
# =============================================================================


class TestPlotWriteFilter:
    """Tests for _plot_write_filter (write access)."""

    async def test_owner_has_write(
        self, db: AsyncSession, owner: User, owned_plot: Plot
    ):
        """The plot creator has write access."""
        writable = await _plots_writable(db, owner.id)
        assert owned_plot.id in writable

    async def test_stranger_no_write(
        self, db: AsyncSession, stranger: User, owned_plot: Plot
    ):
        """A stranger has no write access."""
        writable = await _plots_writable(db, stranger.id)
        assert owned_plot.id not in writable

    async def test_editor_has_write(
        self, db: AsyncSession, editor_user: User, owned_plot: Plot
    ):
        """An EDITOR collaborator has write access."""
        collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=owned_plot.id,
            user_id=editor_user.id,
            email=editor_user.email,
            role=CollaboratorRole.EDITOR,
        )
        db.add(collab)
        await db.commit()

        writable = await _plots_writable(db, editor_user.id)
        assert owned_plot.id in writable

    async def test_viewer_no_write(
        self, db: AsyncSession, viewer_user: User, owned_plot: Plot
    ):
        """A VIEWER collaborator does NOT have write access."""
        collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=owned_plot.id,
            user_id=viewer_user.id,
            email=viewer_user.email,
            role=CollaboratorRole.VIEWER,
        )
        db.add(collab)
        await db.commit()

        writable = await _plots_writable(db, viewer_user.id)
        assert owned_plot.id not in writable
