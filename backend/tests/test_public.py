"""Tests for public share endpoints (/api/public/share/{token}, /api/public/explore)."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task
from app.models.artifact import Artifact
from app.models.plot_share import PlotShare
from app.models.enum import ArtifactType, TaskStatus, TaskPriority
from tests.conftest import auth_headers


# =============================================================================
# GET /api/public/share/{token} -- get shared plot
# =============================================================================


class TestGetSharedPlot:
    """Tests for the public shared plot endpoint."""

    async def test_get_shared_plot_success(
        self,
        client: AsyncClient,
        test_plot: Plot,
        test_share: PlotShare,
    ):
        """A valid active share token returns the shared plot data."""
        resp = await client.get(f"/api/public/share/{test_share.token}")
        assert resp.status_code == 200
        body = resp.json()
        assert "plot" in body
        assert body["plot"]["id"] == str(test_plot.id)
        assert body["plot"]["name"] == test_plot.name
        assert "tasks" in body
        assert isinstance(body["tasks"], list)

    async def test_get_shared_plot_invalid_token(self, client: AsyncClient):
        """An invalid token returns 404."""
        resp = await client.get("/api/public/share/nonexistent-token-12345")
        assert resp.status_code == 404

    async def test_get_shared_plot_no_auth_needed(
        self,
        client: AsyncClient,
        test_share: PlotShare,
    ):
        """No authentication header is needed for public share endpoints."""
        resp = await client.get(f"/api/public/share/{test_share.token}")
        assert resp.status_code == 200

    async def test_get_shared_plot_includes_tasks(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_plot: Plot,
        test_task: Task,
        test_share: PlotShare,
    ):
        """Shared plot includes tasks from the plot."""
        resp = await client.get(f"/api/public/share/{test_share.token}")
        assert resp.status_code == 200
        body = resp.json()
        task_ids = [t["id"] for t in body["tasks"]]
        assert str(test_task.id) in task_ids

    async def test_inactive_share_returns_404(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_plot: Plot,
        test_user: User,
    ):
        """An inactive share token returns 404."""
        inactive_share = PlotShare(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            token=str(uuid.uuid4()),
            is_active=False,
            allowed_views=[],
            created_by_id=test_user.id,
        )
        db.add(inactive_share)
        await db.commit()

        resp = await client.get(f"/api/public/share/{inactive_share.token}")
        assert resp.status_code == 404


# =============================================================================
# GET /api/public/share/{token}/artifacts -- list artifacts for shared plot
# =============================================================================


class TestGetSharedArtifacts:
    """Tests for listing artifacts on a shared plot."""

    async def test_get_shared_artifacts_empty(
        self,
        client: AsyncClient,
        test_share: PlotShare,
    ):
        """A shared plot with no artifacts returns an empty list."""
        resp = await client.get(f"/api/public/share/{test_share.token}/artifacts")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_get_shared_artifacts_with_data(
        self,
        client: AsyncClient,
        test_share: PlotShare,
        test_task: Task,
        test_artifact: Artifact,
    ):
        """Artifacts from the shared plot are returned."""
        resp = await client.get(f"/api/public/share/{test_share.token}/artifacts")
        assert resp.status_code == 200
        body = resp.json()
        artifact_ids = [a["id"] for a in body]
        assert str(test_artifact.id) in artifact_ids

    async def test_get_shared_artifacts_invalid_token(self, client: AsyncClient):
        """Invalid token returns 404."""
        resp = await client.get("/api/public/share/bad-token/artifacts")
        assert resp.status_code == 404


# =============================================================================
# GET /api/public/share/{token}/tasks/{task_id}/artifacts -- task artifacts
# =============================================================================


class TestGetSharedTaskArtifacts:
    """Tests for listing artifacts of a specific task in a shared plot."""

    async def test_get_shared_task_artifacts(
        self,
        client: AsyncClient,
        test_share: PlotShare,
        test_task: Task,
        test_artifact: Artifact,
    ):
        """Artifacts for a specific task in the shared plot are returned."""
        resp = await client.get(
            f"/api/public/share/{test_share.token}/tasks/{test_task.id}/artifacts"
        )
        assert resp.status_code == 200
        body = resp.json()
        artifact_ids = [a["id"] for a in body]
        assert str(test_artifact.id) in artifact_ids

    async def test_get_shared_task_artifacts_wrong_task(
        self,
        client: AsyncClient,
        test_share: PlotShare,
    ):
        """A task ID not belonging to the shared plot returns 404."""
        fake_task_id = uuid.uuid4()
        resp = await client.get(
            f"/api/public/share/{test_share.token}/tasks/{fake_task_id}/artifacts"
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/public/explore -- gallery
# =============================================================================


class TestExploreGallery:
    """Tests for the public explore/gallery endpoint."""

    async def test_explore_returns_list(self, client: AsyncClient):
        """The explore endpoint returns a list (may be empty)."""
        resp = await client.get("/api/public/explore")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_explore_listed_share_appears(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_plot: Plot,
        test_user: User,
    ):
        """A share with is_listed=True appears in explore results."""
        listed_share = PlotShare(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            token=str(uuid.uuid4()),
            is_active=True,
            is_listed=True,
            allowed_views=[],
            created_by_id=test_user.id,
        )
        db.add(listed_share)
        await db.commit()

        resp = await client.get("/api/public/explore")
        assert resp.status_code == 200
        body = resp.json()
        plot_ids = [item["id"] for item in body]
        assert str(test_plot.id) in plot_ids
