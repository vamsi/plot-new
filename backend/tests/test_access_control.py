"""Cross-cutting access control tests.

Validates the entire access chain: plot -> task -> thread/artifact.
Covers owner, EDITOR, VIEWER, and non-member access patterns.
"""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task
from app.models.thread import Thread
from app.models.artifact import Artifact
from app.models.phase import Phase
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from tests.conftest import auth_headers


# =============================================================================
# Helpers
# =============================================================================


async def _create_task_via_api(
    client: AsyncClient, plot_id: uuid.UUID, user: User, **overrides
) -> dict:
    """Create a task through the API and return the response body."""
    payload = {"title": "Test Task", **overrides}
    resp = await client.post(
        f"/api/plots/{plot_id}/tasks",
        json=payload,
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, f"Expected 201, got {resp.status_code}: {resp.text}"
    return resp.json()


# =============================================================================
# Owner CRUD on tasks
# =============================================================================


class TestOwnerTaskCRUD:
    """Owner has full CRUD access to tasks on their plot."""

    async def test_owner_can_create_task(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can create tasks."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Owner Task"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201

    async def test_owner_can_read_task(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """Owner can read tasks."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200

    async def test_owner_can_update_task(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """Owner can update tasks."""
        resp = await client.patch(
            f"/api/tasks/{test_task.id}",
            json={"title": "Updated by Owner"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "Updated by Owner"

    async def test_owner_can_delete_task(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can delete tasks."""
        task = await _create_task_via_api(client, test_plot.id, test_user)
        resp = await client.delete(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204


# =============================================================================
# EDITOR collaborator CRUD on tasks
# =============================================================================


class TestEditorTaskCRUD:
    """An EDITOR collaborator has full CRUD access to tasks."""

    async def test_editor_can_create_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """EDITOR collaborator can create tasks."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Editor Task"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 201

    async def test_editor_can_read_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        collaborator: PlotCollaborator,
    ):
        """EDITOR collaborator can read tasks."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200

    async def test_editor_can_update_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        collaborator: PlotCollaborator,
    ):
        """EDITOR collaborator can update tasks."""
        resp = await client.patch(
            f"/api/tasks/{test_task.id}",
            json={"title": "Updated by Editor"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "Updated by Editor"

    async def test_editor_can_delete_task(
        self,
        client: AsyncClient,
        test_user: User,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """EDITOR collaborator can delete tasks."""
        task = await _create_task_via_api(client, test_plot.id, test_user)
        resp = await client.delete(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 204


# =============================================================================
# VIEWER collaborator access on tasks
# =============================================================================


class TestViewerTaskAccess:
    """A VIEWER collaborator can read but not write tasks."""

    async def test_viewer_can_read_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        viewer_collaborator: PlotCollaborator,
    ):
        """VIEWER collaborator can read tasks."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200

    async def test_viewer_cannot_create_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        viewer_collaborator: PlotCollaborator,
    ):
        """VIEWER collaborator cannot create tasks (write denied)."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Viewer Task"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_viewer_cannot_update_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        viewer_collaborator: PlotCollaborator,
    ):
        """VIEWER collaborator cannot update tasks (write denied)."""
        resp = await client.patch(
            f"/api/tasks/{test_task.id}",
            json={"title": "Viewer Edit"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_viewer_cannot_delete_task(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        viewer_collaborator: PlotCollaborator,
    ):
        """VIEWER collaborator cannot delete tasks (write denied)."""
        resp = await client.delete(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# Non-member access on tasks
# =============================================================================


class TestNonMemberTaskAccess:
    """A non-member gets 404 on all task operations."""

    async def test_non_member_cannot_list_tasks(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """Non-member cannot list tasks."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/tasks",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_get_task(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot get a task."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_create_task(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """Non-member cannot create tasks."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Nope"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_update_task(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot update a task."""
        resp = await client.patch(
            f"/api/tasks/{test_task.id}",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_delete_task(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot delete a task."""
        resp = await client.delete(
            f"/api/tasks/{test_task.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# Access chain: artifact -> task -> plot
# =============================================================================


class TestArtifactAccessChain:
    """Non-member gets 404 on artifacts via the task -> plot chain."""

    async def test_non_member_cannot_get_artifact(
        self, client: AsyncClient, other_user: User, test_artifact: Artifact
    ):
        """Non-member gets 404 on artifact from inaccessible plot."""
        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_list_task_artifacts(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot list artifacts for a task."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/artifacts",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_update_artifact(
        self, client: AsyncClient, other_user: User, test_artifact: Artifact
    ):
        """Non-member cannot update an artifact."""
        resp = await client.patch(
            f"/api/artifacts/{test_artifact.id}",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# Access chain: thread -> task -> plot
# =============================================================================


class TestThreadAccessChain:
    """Non-member gets 404 on threads via the task -> plot chain."""

    async def test_non_member_cannot_get_thread(
        self, client: AsyncClient, other_user: User, test_thread: Thread
    ):
        """Non-member gets 404 on thread from inaccessible plot."""
        resp = await client.get(
            f"/api/threads/{test_thread.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_list_task_threads(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot list threads for a task."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/threads",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_create_thread(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """Non-member cannot create threads on a task."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/threads",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# Access chain: phase -> plot
# =============================================================================


class TestPhaseAccessChain:
    """Non-member gets 404 on phases of inaccessible plots."""

    async def test_non_member_cannot_get_phase(
        self, client: AsyncClient, other_user: User, test_phase: Phase
    ):
        """Non-member gets 404 on phase from inaccessible plot."""
        resp = await client.get(
            f"/api/phases/{test_phase.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_list_phases(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """Non-member cannot list phases for a plot."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/phases",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_non_member_cannot_create_phase(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """Non-member cannot create phases in a plot."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/phases",
            json={"name": "Hacked Phase", "slug": "hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404
