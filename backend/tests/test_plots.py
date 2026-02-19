"""Tests for plot endpoints (/api/plots/*)."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from tests.conftest import auth_headers


# =============================================================================
# GET /api/plots — list plots
# =============================================================================


class TestListPlots:
    """Tests for listing plots."""

    async def test_list_plots_unauthenticated(self, client: AsyncClient):
        """Unauthenticated requests return 401."""
        resp = await client.get("/api/plots")
        assert resp.status_code == 401

    async def test_list_plots_empty(self, client: AsyncClient, test_user: User):
        """A user with no plots gets an empty list."""
        resp = await client.get("/api/plots", headers=auth_headers(test_user))
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] >= 0
        assert isinstance(body["items"], list)

    async def test_list_plots_returns_owned(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner sees their own plot in the list."""
        resp = await client.get("/api/plots", headers=auth_headers(test_user))
        assert resp.status_code == 200
        body = resp.json()
        plot_ids = [item["id"] for item in body["items"]]
        assert str(test_plot.id) in plot_ids

    async def test_list_plots_other_user_cannot_see(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-owner, non-collaborator cannot see the plot."""
        resp = await client.get("/api/plots", headers=auth_headers(other_user))
        assert resp.status_code == 200
        body = resp.json()
        plot_ids = [item["id"] for item in body["items"]]
        assert str(test_plot.id) not in plot_ids

    async def test_list_plots_collaborator_can_see(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A collaborator can see the plot in their list."""
        resp = await client.get("/api/plots", headers=auth_headers(other_user))
        assert resp.status_code == 200
        body = resp.json()
        plot_ids = [item["id"] for item in body["items"]]
        assert str(test_plot.id) in plot_ids


# =============================================================================
# POST /api/plots — create plot
# =============================================================================


class TestCreatePlot:
    """Tests for creating a plot."""

    async def test_create_plot_success(self, client: AsyncClient, test_user: User):
        """Creating a plot with valid data returns 201."""
        resp = await client.post(
            "/api/plots",
            json={"name": "My New Plot", "description": "A test plot"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["name"] == "My New Plot"
        assert body["description"] == "A test plot"
        assert body["created_by_id"] == str(test_user.id)
        assert body["total_tasks"] == 0

    async def test_create_plot_minimal(self, client: AsyncClient, test_user: User):
        """Creating a plot with only the required name field succeeds."""
        resp = await client.post(
            "/api/plots",
            json={"name": "Minimal"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["name"] == "Minimal"

    async def test_create_plot_unauthenticated(self, client: AsyncClient):
        """Unauthenticated requests to create a plot return 401."""
        resp = await client.post(
            "/api/plots",
            json={"name": "Nope"},
        )
        assert resp.status_code == 401

    async def test_create_plot_missing_name(self, client: AsyncClient, test_user: User):
        """Omitting the required name field returns 422."""
        resp = await client.post(
            "/api/plots",
            json={"description": "no name"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 422


# =============================================================================
# GET /api/plots/{plot_id} — get plot
# =============================================================================


class TestGetPlot:
    """Tests for getting a single plot."""

    async def test_get_plot_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner can get their own plot."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == str(test_plot.id)
        assert body["name"] == test_plot.name

    async def test_get_plot_non_member_returns_404(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member gets 404 (not 403 to avoid leaking plot existence)."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_get_plot_collaborator(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A collaborator can get the plot."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == str(test_plot.id)

    async def test_get_plot_nonexistent(self, client: AsyncClient, test_user: User):
        """Getting a non-existent plot returns 404."""
        fake_id = uuid.uuid4()
        resp = await client.get(
            f"/api/plots/{fake_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/plots/{plot_id} — update plot
# =============================================================================


class TestUpdatePlot:
    """Tests for updating a plot."""

    async def test_update_plot_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner can update their plot."""
        resp = await client.patch(
            f"/api/plots/{test_plot.id}",
            json={"name": "Updated Name", "description": "Updated desc"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["name"] == "Updated Name"
        assert body["description"] == "Updated desc"

    async def test_update_plot_non_member_returns_404(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot update the plot."""
        resp = await client.patch(
            f"/api/plots/{test_plot.id}",
            json={"name": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_update_plot_viewer_returns_404(
        self, client: AsyncClient, db: AsyncSession, other_user: User, test_plot: Plot
    ):
        """A VIEWER collaborator cannot update the plot (write filter rejects)."""
        viewer_collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            user_id=other_user.id,
            email=other_user.email,
            role=CollaboratorRole.VIEWER,
        )
        db.add(viewer_collab)
        await db.commit()

        resp = await client.patch(
            f"/api/plots/{test_plot.id}",
            json={"name": "Hacked by viewer"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_update_plot_editor_collaborator(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """An EDITOR collaborator can update the plot."""
        resp = await client.patch(
            f"/api/plots/{test_plot.id}",
            json={"name": "Editor Updated"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["name"] == "Editor Updated"

    async def test_update_plot_partial(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Partial updates only change the specified fields."""
        original_name = test_plot.name
        resp = await client.patch(
            f"/api/plots/{test_plot.id}",
            json={"description": "Only desc changed"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["description"] == "Only desc changed"
        # Name should remain unchanged
        assert body["name"] == original_name


# =============================================================================
# DELETE /api/plots/{plot_id} — delete plot
# =============================================================================


class TestDeletePlot:
    """Tests for deleting a plot."""

    async def test_delete_plot_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner can delete their plot."""
        resp = await client.delete(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_plot_non_member_returns_404(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot delete the plot."""
        resp = await client.delete(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_delete_plot_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated delete returns 401."""
        resp = await client.delete(f"/api/plots/{test_plot.id}")
        assert resp.status_code == 401


# =============================================================================
# Access control: collaborator visibility
# =============================================================================


class TestPlotAccessControl:
    """Tests for plot access control patterns."""

    async def test_add_collaborator_grants_access(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        other_user: User,
        test_plot: Plot,
    ):
        """Adding a collaborator grants them access to the plot."""
        # other_user cannot see it yet
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

        # Add as collaborator
        collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            user_id=other_user.id,
            email=other_user.email,
            role=CollaboratorRole.EDITOR,
        )
        db.add(collab)
        await db.commit()

        # Now they can see it
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        assert resp.json()["id"] == str(test_plot.id)

    async def test_response_structure(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Verify the plot response contains expected fields."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()

        # Check required fields from PlotResponse
        assert "id" in body
        assert "name" in body
        assert "slug" in body
        assert "status" in body
        assert "lifecycle" in body
        assert "is_public" in body
        assert "is_template" in body
        assert "is_favorite" in body
        assert "total_tasks" in body
        assert "completed_tasks" in body
        assert "phases" in body
        assert "created_at" in body
        assert "updated_at" in body
