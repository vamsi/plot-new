"""Tests for thread endpoints (/api/tasks/{task_id}/threads, /api/threads/{thread_id}, etc.)."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task
from app.models.thread import Thread
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from tests.conftest import auth_headers


# =============================================================================
# Helpers
# =============================================================================


async def _create_thread_via_api(
    client: AsyncClient, task_id: uuid.UUID, user: User, **overrides
) -> dict:
    """Create a task-level thread through the API and return the response body."""
    payload = {"title": "Test Thread", **overrides}
    resp = await client.post(
        f"/api/tasks/{task_id}/threads",
        json=payload,
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, f"Expected 201, got {resp.status_code}: {resp.text}"
    return resp.json()


# =============================================================================
# GET /api/tasks/{task_id}/threads -- list threads for task
# =============================================================================


class TestListTaskThreads:
    """Tests for listing threads on a task."""

    async def test_list_threads_empty(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """A task with no threads returns an empty list."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/threads",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_list_threads_returns_created(
        self, client: AsyncClient, test_user: User, test_task: Task, test_thread: Thread
    ):
        """Created threads appear in the list."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/threads",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        thread_ids = [t["id"] for t in body]
        assert str(test_thread.id) in thread_ids

    async def test_list_threads_non_member(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """A non-member cannot list threads for a task."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/threads",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# POST /api/tasks/{task_id}/threads -- create thread
# =============================================================================


class TestCreateTaskThread:
    """Tests for creating a thread on a task."""

    async def test_create_thread_success(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """Creating a thread with valid data returns 201."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/threads",
            json={"title": "Discussion Thread"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["title"] == "Discussion Thread"
        assert body["task_id"] == str(test_task.id)
        assert body["created_by_id"] == str(test_user.id)

    async def test_create_thread_unauthenticated(
        self, client: AsyncClient, test_task: Task
    ):
        """Unauthenticated thread creation returns 401."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/threads",
            json={"title": "Nope"},
        )
        assert resp.status_code == 401

    async def test_create_thread_non_member(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """A non-member cannot create threads on a task."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/threads",
            json={"title": "Unauthorized"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/threads/{thread_id} -- get thread
# =============================================================================


class TestGetThread:
    """Tests for getting a single thread."""

    async def test_get_thread_owner(
        self, client: AsyncClient, test_user: User, test_thread: Thread
    ):
        """The owner can get a thread by ID."""
        resp = await client.get(
            f"/api/threads/{test_thread.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == str(test_thread.id)

    async def test_get_thread_non_member(
        self, client: AsyncClient, other_user: User, test_thread: Thread
    ):
        """A non-member gets 404 on a thread from an inaccessible plot."""
        resp = await client.get(
            f"/api/threads/{test_thread.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_get_thread_nonexistent(
        self, client: AsyncClient, test_user: User
    ):
        """Getting a non-existent thread returns 404."""
        fake_id = uuid.uuid4()
        resp = await client.get(
            f"/api/threads/{fake_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/threads/{thread_id} -- update thread
# =============================================================================


class TestUpdateThread:
    """Tests for updating a thread."""

    async def test_update_thread_title(
        self, client: AsyncClient, test_user: User, test_thread: Thread
    ):
        """Owner can update a thread's title."""
        resp = await client.patch(
            f"/api/threads/{test_thread.id}",
            json={"title": "Updated Title"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "Updated Title"


# =============================================================================
# DELETE /api/threads/{thread_id} -- delete thread
# =============================================================================


class TestDeleteThread:
    """Tests for deleting a thread."""

    async def test_delete_thread_owner(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """The owner can delete a thread."""
        thread_data = await _create_thread_via_api(client, test_task.id, test_user)
        resp = await client.delete(
            f"/api/threads/{thread_data['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/threads/{thread_data['id']}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_thread_non_member(
        self, client: AsyncClient, other_user: User, test_thread: Thread
    ):
        """A non-member cannot delete a thread."""
        resp = await client.delete(
            f"/api/threads/{test_thread.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/threads/{thread_id}/messages -- list messages
# =============================================================================


class TestListMessages:
    """Tests for listing messages in a thread."""

    async def test_list_messages_empty(
        self, client: AsyncClient, test_user: User, test_thread: Thread
    ):
        """A thread with no messages returns an empty list."""
        resp = await client.get(
            f"/api/threads/{test_thread.id}/messages",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)
        assert len(resp.json()) == 0

    async def test_list_messages_returns_created(
        self, client: AsyncClient, test_user: User, test_thread: Thread
    ):
        """Created messages appear in the list."""
        # Create a message first
        await client.post(
            f"/api/threads/{test_thread.id}/messages",
            json={"content": "Hello world", "role": "user"},
            headers=auth_headers(test_user),
        )

        resp = await client.get(
            f"/api/threads/{test_thread.id}/messages",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) >= 1
        assert body[0]["content"] == "Hello world"


# =============================================================================
# POST /api/threads/{thread_id}/messages -- create message
# =============================================================================


class TestCreateMessage:
    """Tests for creating a message in a thread."""

    async def test_create_message_success(
        self, client: AsyncClient, test_user: User, test_thread: Thread
    ):
        """Creating a message with valid data returns 201."""
        resp = await client.post(
            f"/api/threads/{test_thread.id}/messages",
            json={"content": "Test message", "role": "user"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["content"] == "Test message"
        assert body["role"] == "user"
        assert body["thread_id"] == str(test_thread.id)
        assert body["user_id"] == str(test_user.id)


# =============================================================================
# POST /api/plots/{plot_id}/threads -- create plot-level thread
# =============================================================================


class TestCreatePlotThread:
    """Tests for creating a plot-level thread."""

    async def test_create_plot_thread_success(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a plot-level thread returns 201."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/threads",
            json={"title": "Plot Discussion"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["title"] == "Plot Discussion"
        assert body["plot_id"] == str(test_plot.id)
        assert body["task_id"] is None

    async def test_create_plot_thread_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot create plot-level threads."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/threads",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/plots/{plot_id}/threads -- list plot-level threads
# =============================================================================


class TestListPlotThreads:
    """Tests for listing plot-level threads."""

    async def test_list_plot_threads(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Plot-level threads are listed correctly."""
        # Create a plot-level thread
        create_resp = await client.post(
            f"/api/plots/{test_plot.id}/threads",
            json={"title": "Plot Chat"},
            headers=auth_headers(test_user),
        )
        assert create_resp.status_code == 201
        thread_id = create_resp.json()["id"]

        resp = await client.get(
            f"/api/plots/{test_plot.id}/threads",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        thread_ids = [t["id"] for t in resp.json()]
        assert thread_id in thread_ids
