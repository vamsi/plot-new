"""Tests for task endpoints (/api/plots/{plot_id}/tasks, /api/tasks/{task_id})."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole, TaskStatus, TaskPriority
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
# POST /api/plots/{plot_id}/tasks — create task
# =============================================================================


class TestCreateTask:
    """Tests for creating tasks."""

    async def test_create_task_success(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a task with valid data returns 201."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "My Task", "description": "Do the thing"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["title"] == "My Task"
        assert body["description"] == "Do the thing"
        assert body["status"] == "todo"
        assert body["priority"] == "medium"
        assert body["plot_id"] == str(test_plot.id)
        assert body["is_done"] is False

    async def test_create_task_with_status_and_priority(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a task with explicit status and priority."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={
                "title": "Urgent Task",
                "status": "in_progress",
                "priority": "high",
            },
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["status"] == "in_progress"
        assert body["priority"] == "high"

    async def test_create_task_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated task creation returns 401."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Nope"},
        )
        assert resp.status_code == 401

    async def test_create_task_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot create tasks in a plot."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Unauthorized task"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_create_task_missing_title(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Omitting the required title returns 422."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"description": "no title"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 422

    async def test_create_task_editor_collaborator(
        self,
        client: AsyncClient,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """An EDITOR collaborator can create tasks."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Collab Task"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 201
        assert resp.json()["title"] == "Collab Task"

    async def test_create_task_increments_total(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a task increments the plot's total_tasks counter."""
        # Get initial count
        plot_resp = await client.get(
            f"/api/plots/{test_plot.id}", headers=auth_headers(test_user)
        )
        initial_total = plot_resp.json()["total_tasks"]

        # Create a task
        await _create_task_via_api(client, test_plot.id, test_user, title="Counter task")

        # Verify count increased
        plot_resp = await client.get(
            f"/api/plots/{test_plot.id}", headers=auth_headers(test_user)
        )
        assert plot_resp.json()["total_tasks"] == initial_total + 1


# =============================================================================
# GET /api/tasks/{task_id} — get task
# =============================================================================


class TestGetTask:
    """Tests for getting a single task."""

    async def test_get_task_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The plot owner can get a task by ID."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.get(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == task["id"]
        assert body["title"] == task["title"]

    async def test_get_task_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot get a task from another user's plot."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.get(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_get_task_collaborator(
        self,
        client: AsyncClient,
        test_user: User,
        other_user: User,
        test_plot: Plot,
        collaborator: PlotCollaborator,
    ):
        """A collaborator can get tasks from the plot."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.get(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 200
        assert resp.json()["id"] == task["id"]

    async def test_get_task_nonexistent(self, client: AsyncClient, test_user: User):
        """Getting a non-existent task returns 404."""
        fake_id = uuid.uuid4()
        resp = await client.get(
            f"/api/tasks/{fake_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 404

    async def test_get_task_response_structure(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Verify the task response contains expected fields."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.get(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(test_user),
        )
        body = resp.json()

        # Check required fields from TaskResponse
        assert "id" in body
        assert "title" in body
        assert "status" in body
        assert "priority" in body
        assert "plot_id" in body
        assert "order" in body
        assert "is_done" in body
        assert "ai_generated" in body
        assert "tags" in body
        assert "properties" in body
        assert "created_at" in body
        assert "updated_at" in body


# =============================================================================
# PATCH /api/tasks/{task_id} — update task
# =============================================================================


class TestUpdateTask:
    """Tests for updating tasks."""

    async def test_update_task_title(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can update a task's title."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/tasks/{task['id']}",
            json={"title": "Updated Title"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "Updated Title"

    async def test_update_task_status(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Updating status to done also sets is_done to True."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/tasks/{task['id']}",
            json={"status": "done"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "done"
        assert body["is_done"] is True

    async def test_update_task_is_done_syncs_status(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Setting is_done=True also updates status to done."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/tasks/{task['id']}",
            json={"is_done": True},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["is_done"] is True
        assert body["status"] == "done"

    async def test_update_task_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot update a task."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/tasks/{task['id']}",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_update_task_viewer_rejected(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        other_user: User,
        test_plot: Plot,
    ):
        """A VIEWER collaborator cannot update tasks."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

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
            f"/api/tasks/{task['id']}",
            json={"title": "Viewer edit"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_update_task_partial(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Partial update only changes specified fields."""
        task = await _create_task_via_api(
            client, test_plot.id, test_user, title="Original", description="Keep me"
        )

        resp = await client.patch(
            f"/api/tasks/{task['id']}",
            json={"title": "Changed"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["title"] == "Changed"
        assert body["description"] == "Keep me"


# =============================================================================
# DELETE /api/tasks/{task_id} — delete task
# =============================================================================


class TestDeleteTask:
    """Tests for deleting tasks."""

    async def test_delete_task_owner(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """The owner can delete a task."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.delete(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_task_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot delete a task."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.delete(
            f"/api/tasks/{task['id']}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_delete_task_unauthenticated(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Unauthenticated delete returns 401."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        resp = await client.delete(f"/api/tasks/{task['id']}")
        assert resp.status_code == 401

    async def test_delete_task_decrements_total(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Deleting a task decrements the plot's total_tasks counter."""
        task = await _create_task_via_api(client, test_plot.id, test_user)

        # Get count after create
        plot_resp = await client.get(
            f"/api/plots/{test_plot.id}", headers=auth_headers(test_user)
        )
        count_before = plot_resp.json()["total_tasks"]

        # Delete the task
        await client.delete(
            f"/api/tasks/{task['id']}", headers=auth_headers(test_user)
        )

        # Verify count decreased
        plot_resp = await client.get(
            f"/api/plots/{test_plot.id}", headers=auth_headers(test_user)
        )
        assert plot_resp.json()["total_tasks"] == count_before - 1


# =============================================================================
# GET /api/plots/{plot_id}/tasks — list tasks
# =============================================================================


class TestListTasks:
    """Tests for listing tasks in a plot."""

    async def test_list_tasks_empty(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Listing tasks for a plot with no tasks returns an empty list."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/tasks",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert isinstance(body, list)

    async def test_list_tasks_returns_created(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Created tasks appear in the list."""
        task = await _create_task_via_api(
            client, test_plot.id, test_user, title="Listed Task"
        )

        resp = await client.get(
            f"/api/plots/{test_plot.id}/tasks",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        titles = [t["title"] for t in resp.json()]
        assert "Listed Task" in titles

    async def test_list_tasks_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot list tasks for a plot."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/tasks",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404
