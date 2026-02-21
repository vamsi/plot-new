"""Tests for phase endpoints (/api/plots/{plot_id}/phases, /api/phases/{phase_id})."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.phase import Phase
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from tests.conftest import auth_headers


# =============================================================================
# GET /api/plots/{plot_id}/phases -- list phases
# =============================================================================


class TestListPhases:
    """Tests for listing phases in a plot."""

    async def test_list_phases_empty(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """A plot with no phases returns an empty list."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/phases",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)
        assert len(resp.json()) == 0

    async def test_list_phases_returns_created(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_phase: Phase
    ):
        """Phases appear in the list after creation."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/phases",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) >= 1
        phase_ids = [p["id"] for p in body]
        assert str(test_phase.id) in phase_ids

    async def test_list_phases_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated requests return 401."""
        resp = await client.get(f"/api/plots/{test_plot.id}/phases")
        assert resp.status_code == 401


# =============================================================================
# POST /api/plots/{plot_id}/phases -- create phase
# =============================================================================


class TestCreatePhase:
    """Tests for creating a phase."""

    async def test_create_phase_success(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a phase with valid data returns 201."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Launch Phase", "slug": "launch-phase", "color": "#EF4444", "order": 0},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["name"] == "Launch Phase"
        assert body["slug"] == "launch-phase"
        assert body["color"] == "#EF4444"
        assert body["plot_id"] == str(test_plot.id)

    async def test_create_phase_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated phase creation returns 401."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Nope", "slug": "nope"},
        )
        assert resp.status_code == 401

    async def test_create_phase_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot create phases in a plot."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Hacked", "slug": "hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/phases/{phase_id} -- get phase
# =============================================================================


class TestGetPhase:
    """Tests for getting a single phase."""

    async def test_get_phase_owner(
        self, client: AsyncClient, test_user: User, test_phase: Phase
    ):
        """The owner can get a phase by ID."""
        resp = await client.get(
            f"/api/phases/{test_phase.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == str(test_phase.id)
        assert body["name"] == test_phase.name

    async def test_get_phase_non_member(
        self, client: AsyncClient, other_user: User, test_phase: Phase
    ):
        """A non-member gets 404 on a phase from an inaccessible plot."""
        resp = await client.get(
            f"/api/phases/{test_phase.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/phases/{phase_id} -- update phase
# =============================================================================


class TestUpdatePhase:
    """Tests for updating a phase."""

    async def test_update_phase_name_and_color(
        self, client: AsyncClient, test_user: User, test_phase: Phase
    ):
        """Owner can update a phase's name and color."""
        resp = await client.patch(
            f"/api/phases/{test_phase.id}",
            json={"name": "Updated Phase", "color": "#10B981"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["name"] == "Updated Phase"
        assert body["color"] == "#10B981"

    async def test_update_phase_non_member(
        self, client: AsyncClient, other_user: User, test_phase: Phase
    ):
        """A non-member cannot update a phase."""
        resp = await client.patch(
            f"/api/phases/{test_phase.id}",
            json={"name": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# DELETE /api/phases/{phase_id} -- delete phase
# =============================================================================


class TestDeletePhase:
    """Tests for deleting a phase."""

    async def test_delete_phase_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner can delete a phase."""
        # Create a phase to delete
        create_resp = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Doomed Phase", "slug": f"doomed-{uuid.uuid4().hex[:6]}"},
            headers=auth_headers(test_user),
        )
        assert create_resp.status_code == 201
        phase_id = create_resp.json()["id"]

        resp = await client.delete(
            f"/api/phases/{phase_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/phases/{phase_id}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_phase_non_member(
        self, client: AsyncClient, other_user: User, test_phase: Phase
    ):
        """A non-member cannot delete a phase."""
        resp = await client.delete(
            f"/api/phases/{test_phase.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PUT /api/plots/{plot_id}/phases/reorder -- reorder phases
# =============================================================================


class TestReorderPhases:
    """Tests for reordering phases within a plot."""

    async def test_reorder_two_phases(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Create two phases and reorder them."""
        # Create two phases
        resp1 = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "First", "slug": f"first-{uuid.uuid4().hex[:6]}", "order": 0},
            headers=auth_headers(test_user),
        )
        assert resp1.status_code == 201
        phase1_id = resp1.json()["id"]

        resp2 = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Second", "slug": f"second-{uuid.uuid4().hex[:6]}", "order": 1},
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 201
        phase2_id = resp2.json()["id"]

        # Reorder: swap them
        resp = await client.put(
            f"/api/plots/{test_plot.id}/phases/reorder",
            json=[
                {"id": phase1_id, "order": 1},
                {"id": phase2_id, "order": 0},
            ],
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) >= 2

        # Verify the first item in sorted response is the one with order=0
        assert body[0]["id"] == phase2_id
        assert body[0]["order"] == 0
        assert body[1]["id"] == phase1_id
        assert body[1]["order"] == 1
