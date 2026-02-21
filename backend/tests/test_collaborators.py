"""Tests for collaborator endpoints (/api/plots/{plot_id}/collaborators)."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from unittest.mock import patch

from app.models.user.user import User
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from tests.conftest import auth_headers


# =============================================================================
# GET /api/plots/{plot_id}/collaborators -- list collaborators
# =============================================================================


class TestListCollaborators:
    """Tests for listing collaborators on a plot."""

    async def test_list_collaborators_by_owner(
        self,
        client: AsyncClient,
        test_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """The owner can list collaborators."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/collaborators",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert isinstance(body, list)
        assert len(body) >= 1
        collab_ids = [c["id"] for c in body]
        assert str(collaborator.id) in collab_ids

    async def test_list_collaborators_by_collaborator(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A collaborator can list other collaborators."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/collaborators",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_list_collaborators_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member gets 404 when listing collaborators."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/collaborators",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_list_collaborators_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated requests return 401."""
        resp = await client.get(f"/api/plots/{test_plot.id}/collaborators")
        assert resp.status_code == 401


# =============================================================================
# POST /api/plots/{plot_id}/collaborators -- add collaborator
# =============================================================================


class TestAddCollaborator:
    """Tests for adding collaborators to a plot."""

    @patch("app.endpoints.collaborators.send_collaborator_invite")
    async def test_add_collaborator_by_email(
        self, mock_send_invite, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """Owner can add a collaborator by email."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/collaborators",
            json={"email": other_user.email, "role": "editor"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["email"] == other_user.email
        assert body["role"] == "editor"
        assert body["user_id"] == str(other_user.id)
        assert body["is_pending"] is False

    @patch("app.endpoints.collaborators.send_collaborator_invite")
    async def test_add_collaborator_pending_invite(
        self, mock_send_invite, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Adding a non-existent email creates a pending invite."""
        fake_email = f"unknown-{uuid.uuid4().hex[:8]}@example.com"
        resp = await client.post(
            f"/api/plots/{test_plot.id}/collaborators",
            json={"email": fake_email, "role": "viewer"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["email"] == fake_email
        assert body["is_pending"] is True
        assert body["user_id"] is None

    @patch("app.endpoints.collaborators.send_collaborator_invite")
    async def test_add_collaborator_duplicate_email(
        self,
        mock_send_invite,
        client: AsyncClient,
        test_user: User,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """Adding a duplicate email returns 409."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/collaborators",
            json={"email": other_user.email, "role": "editor"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 409

    async def test_add_collaborator_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot, third_user: User
    ):
        """A non-member cannot add collaborators to a plot."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/collaborators",
            json={"email": third_user.email, "role": "editor"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_add_collaborator_viewer_cannot_add(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        third_user: User,
        viewer_collaborator: PlotCollaborator,
    ):
        """A VIEWER collaborator cannot add collaborators (write access required)."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/collaborators",
            json={"email": third_user.email, "role": "editor"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/plots/{plot_id}/collaborators/{id} -- change role
# =============================================================================


class TestUpdateCollaborator:
    """Tests for updating a collaborator's role."""

    async def test_change_collaborator_role(
        self,
        client: AsyncClient,
        test_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """Owner can change a collaborator's role."""
        resp = await client.patch(
            f"/api/plots/{test_plot.id}/collaborators/{collaborator.id}",
            json={"role": "viewer"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["role"] == "viewer"

    async def test_change_role_back_to_editor(
        self,
        client: AsyncClient,
        test_user: User,
        test_plot: Plot,
        viewer_collaborator: PlotCollaborator,
    ):
        """Owner can upgrade a VIEWER to EDITOR."""
        resp = await client.patch(
            f"/api/plots/{test_plot.id}/collaborators/{viewer_collaborator.id}",
            json={"role": "editor"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["role"] == "editor"

    async def test_viewer_cannot_change_role(
        self,
        client: AsyncClient,
        db: AsyncSession,
        other_user: User,
        third_user: User,
        test_plot: Plot,
        viewer_collaborator: PlotCollaborator,
    ):
        """A VIEWER cannot change another collaborator's role."""
        # Add third_user as editor so there's someone to target
        third_collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            user_id=third_user.id,
            email=third_user.email,
            role=CollaboratorRole.EDITOR,
        )
        db.add(third_collab)
        await db.commit()

        resp = await client.patch(
            f"/api/plots/{test_plot.id}/collaborators/{third_collab.id}",
            json={"role": "viewer"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# DELETE /api/plots/{plot_id}/collaborators/{id} -- remove collaborator
# =============================================================================


class TestRemoveCollaborator:
    """Tests for removing collaborators from a plot."""

    async def test_remove_collaborator_by_owner(
        self,
        client: AsyncClient,
        test_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """Owner can remove a collaborator."""
        resp = await client.delete(
            f"/api/plots/{test_plot.id}/collaborators/{collaborator.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify they are gone
        list_resp = await client.get(
            f"/api/plots/{test_plot.id}/collaborators",
            headers=auth_headers(test_user),
        )
        collab_ids = [c["id"] for c in list_resp.json()]
        assert str(collaborator.id) not in collab_ids

    async def test_remove_collaborator_non_member(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A non-member cannot remove a collaborator (gets 404 on the plot)."""
        # other_user is the collaborator themselves, so we need a truly outside user
        # But in this fixture, other_user IS the collaborator (editor), so this
        # tests that a non-member third_user can't do it
        pass

    async def test_viewer_cannot_remove_collaborator(
        self,
        client: AsyncClient,
        db: AsyncSession,
        other_user: User,
        third_user: User,
        test_plot: Plot,
        viewer_collaborator: PlotCollaborator,
    ):
        """A VIEWER cannot remove collaborators (write access required)."""
        # Add third_user as editor
        third_collab = PlotCollaborator(
            id=uuid.uuid4(),
            plot_id=test_plot.id,
            user_id=third_user.id,
            email=third_user.email,
            role=CollaboratorRole.EDITOR,
        )
        db.add(third_collab)
        await db.commit()

        resp = await client.delete(
            f"/api/plots/{test_plot.id}/collaborators/{third_collab.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_remove_collaborator(
        self,
        client: AsyncClient,
        third_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A non-member cannot remove collaborators."""
        resp = await client.delete(
            f"/api/plots/{test_plot.id}/collaborators/{collaborator.id}",
            headers=auth_headers(third_user),
        )
        assert resp.status_code == 404
