"""Tests for artifact endpoints (/api/tasks/{task_id}/artifacts, /api/artifacts/{artifact_id})."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task
from app.models.artifact import Artifact
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole, ArtifactType
from app.blocks import block_registry
from app.blocks.registry import ExporterBlock
from tests.conftest import auth_headers


# =============================================================================
# Helpers
# =============================================================================


async def _create_artifact_via_api(
    client: AsyncClient, task_id: uuid.UUID, user: User, **overrides
) -> dict:
    """Create an artifact through the API and return the response body."""
    payload = {
        "title": "Test Artifact",
        "artifact_type": "document",
        "content": {"text": "Some content"},
        **overrides,
    }
    resp = await client.post(
        f"/api/tasks/{task_id}/artifacts",
        json=payload,
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, f"Expected 201, got {resp.status_code}: {resp.text}"
    return resp.json()


# =============================================================================
# GET /api/tasks/{task_id}/artifacts -- list artifacts for task
# =============================================================================


class TestListTaskArtifacts:
    """Tests for listing artifacts on a task."""

    async def test_list_artifacts_empty(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """A task with no artifacts returns an empty list."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/artifacts",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_list_artifacts_returns_created(
        self, client: AsyncClient, test_user: User, test_task: Task, test_artifact: Artifact
    ):
        """Created artifacts appear in the list."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/artifacts",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        artifact_ids = [a["id"] for a in body]
        assert str(test_artifact.id) in artifact_ids

    async def test_list_artifacts_non_member(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """A non-member cannot list artifacts for a task."""
        resp = await client.get(
            f"/api/tasks/{test_task.id}/artifacts",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# POST /api/tasks/{task_id}/artifacts -- create artifact
# =============================================================================


class TestCreateArtifact:
    """Tests for creating an artifact."""

    async def test_create_artifact_success(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """Creating an artifact with valid data returns 201."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/artifacts",
            json={
                "title": "My Document",
                "description": "A test document",
                "artifact_type": "document",
                "content": {"text": "Hello world"},
            },
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["title"] == "My Document"
        assert body["description"] == "A test document"
        assert body["artifact_type"] == "document"
        assert body["artifact_type_key"] == "document"
        assert body["task_id"] == str(test_task.id)
        assert body["created_by_id"] == str(test_user.id)

    async def test_create_artifact_unauthenticated(
        self, client: AsyncClient, test_task: Task
    ):
        """Unauthenticated artifact creation returns 401."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/artifacts",
            json={
                "title": "Nope",
                "artifact_type": "document",
                "content": {"text": "no"},
            },
        )
        assert resp.status_code == 401

    async def test_create_artifact_non_member(
        self, client: AsyncClient, other_user: User, test_task: Task
    ):
        """A non-member cannot create artifacts on a task."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/artifacts",
            json={
                "title": "Unauthorized",
                "artifact_type": "document",
                "content": {"text": "hack"},
            },
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_create_artifact_spreadsheet_type(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """Creating a spreadsheet artifact works."""
        resp = await client.post(
            f"/api/tasks/{test_task.id}/artifacts",
            json={
                "title": "Budget Spreadsheet",
                "artifact_type": "spreadsheet",
                "content": {"rows": [], "columns": []},
            },
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        assert resp.json()["artifact_type"] == "spreadsheet"


# =============================================================================
# GET /api/artifacts/{artifact_id} -- get artifact
# =============================================================================


class TestGetArtifact:
    """Tests for getting a single artifact."""

    async def test_get_artifact_owner(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact
    ):
        """The owner can get an artifact by ID."""
        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["id"] == str(test_artifact.id)
        assert body["title"] == test_artifact.title
        assert body["artifact_type_key"] == "document"
        assert body["content"] == test_artifact.content

    async def test_get_artifact_non_member(
        self, client: AsyncClient, other_user: User, test_artifact: Artifact
    ):
        """A non-member gets 404 on an artifact from an inaccessible plot."""
        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_get_artifact_nonexistent(
        self, client: AsyncClient, test_user: User
    ):
        """Getting a non-existent artifact returns 404."""
        fake_id = uuid.uuid4()
        resp = await client.get(
            f"/api/artifacts/{fake_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/artifacts/{artifact_id} -- update artifact
# =============================================================================


class TestUpdateArtifact:
    """Tests for updating an artifact."""

    async def test_update_artifact_title_and_content(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact
    ):
        """Owner can update an artifact's title and content."""
        resp = await client.patch(
            f"/api/artifacts/{test_artifact.id}",
            json={"title": "Updated Artifact", "content": {"text": "New content"}},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["title"] == "Updated Artifact"
        assert body["content"] == {"text": "New content"}

    async def test_update_artifact_partial(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact
    ):
        """Partial update only changes specified fields."""
        original_content = test_artifact.content
        resp = await client.patch(
            f"/api/artifacts/{test_artifact.id}",
            json={"title": "Only Title Changed"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["title"] == "Only Title Changed"
        assert body["content"] == original_content

    async def test_update_artifact_non_member(
        self, client: AsyncClient, other_user: User, test_artifact: Artifact
    ):
        """A non-member cannot update an artifact."""
        resp = await client.patch(
            f"/api/artifacts/{test_artifact.id}",
            json={"title": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# DELETE /api/artifacts/{artifact_id} -- delete artifact
# =============================================================================


class TestDeleteArtifact:
    """Tests for deleting an artifact."""

    async def test_delete_artifact_owner(
        self, client: AsyncClient, test_user: User, test_task: Task
    ):
        """The owner can delete an artifact."""
        artifact = await _create_artifact_via_api(client, test_task.id, test_user)

        resp = await client.delete(
            f"/api/artifacts/{artifact['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/artifacts/{artifact['id']}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_artifact_non_member(
        self, client: AsyncClient, other_user: User, test_artifact: Artifact
    ):
        """A non-member cannot delete an artifact."""
        resp = await client.delete(
            f"/api/artifacts/{test_artifact.id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# GET /api/plots/{plot_id}/artifacts -- list all artifacts for plot
# =============================================================================


class TestListPlotArtifacts:
    """Tests for listing all artifacts across a plot."""

    async def test_list_plot_artifacts(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task, test_artifact: Artifact
    ):
        """Artifacts from all tasks in the plot are listed."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/artifacts",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        artifact_ids = [a["id"] for a in body]
        assert str(test_artifact.id) in artifact_ids

    async def test_list_plot_artifacts_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot list artifacts for a plot."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/artifacts",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# POST /api/artifacts/{artifact_id}/copy -- copy artifact
# =============================================================================


class TestCopyArtifact:
    """Tests for copying an artifact to another task."""

    async def test_copy_artifact_to_same_plot_task(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task, test_artifact: Artifact
    ):
        """Copying an artifact to another task in the same plot succeeds."""
        # Create a second task in the same plot
        task_resp = await client.post(
            f"/api/plots/{test_plot.id}/tasks",
            json={"title": "Target Task"},
            headers=auth_headers(test_user),
        )
        assert task_resp.status_code == 201
        target_task_id = task_resp.json()["id"]

        resp = await client.post(
            f"/api/artifacts/{test_artifact.id}/copy",
            params={"target_task_id": target_task_id},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["task_id"] == target_task_id
        assert body["title"] == f"{test_artifact.title} (Copy)"
        assert body["content"] == test_artifact.content
        assert body["artifact_type_key"] == "document"


# =============================================================================
# GET /api/artifacts/{artifact_id}/export/{format_key} -- export artifact
# =============================================================================


class TestExportArtifact:
    """Tests for artifact export endpoint."""

    async def test_export_artifact_sanitizes_filename(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact, monkeypatch
    ):
        """Export returns bytes and a safe Content-Disposition filename."""

        async def _handler(content: dict, metadata: dict | None = None) -> bytes:
            return b"ok-bytes"

        exporter = ExporterBlock(
            artifact_type="document",
            format_key="txt",
            label="Text",
            mime_type="text/plain",
            extension=".txt",
            handler=_handler,
            availability_check=lambda: (True, None),
        )

        monkeypatch.setattr(block_registry, "get_exporter", lambda *_args, **_kwargs: exporter)
        monkeypatch.setattr(block_registry, "check_exporter_availability", lambda *_args, **_kwargs: (True, None))

        update_resp = await client.patch(
            f"/api/artifacts/{test_artifact.id}",
            json={"title": 'Quarterly "Plan" / 2026'},
            headers=auth_headers(test_user),
        )
        assert update_resp.status_code == 200

        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}/export/txt",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.content == b"ok-bytes"
        assert resp.headers["content-type"].startswith("text/plain")
        assert resp.headers["content-disposition"] == 'attachment; filename="Quarterly_Plan_ _ 2026.txt"'

    async def test_export_artifact_unavailable_exporter(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact, monkeypatch
    ):
        """Unavailable exporters return 501 with a user-safe message."""

        async def _handler(content: dict, metadata: dict | None = None) -> bytes:
            return b"unused"

        exporter = ExporterBlock(
            artifact_type="document",
            format_key="pdf",
            label="PDF",
            mime_type="application/pdf",
            extension=".pdf",
            handler=_handler,
            availability_check=lambda: (False, "PDF export requires reportlab"),
        )

        monkeypatch.setattr(block_registry, "get_exporter", lambda *_args, **_kwargs: exporter)
        monkeypatch.setattr(
            block_registry,
            "check_exporter_availability",
            lambda *_args, **_kwargs: (False, "PDF export requires reportlab"),
        )

        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}/export/pdf",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 501
        assert resp.json()["detail"] == "PDF export requires reportlab"

    async def test_export_artifact_internal_error_is_not_leaked(
        self, client: AsyncClient, test_user: User, test_artifact: Artifact, monkeypatch
    ):
        """Unexpected exporter exceptions do not leak raw exception text."""

        async def _handler(content: dict, metadata: dict | None = None) -> bytes:
            raise ValueError("boom-internal-details")

        exporter = ExporterBlock(
            artifact_type="document",
            format_key="docx",
            label="Word",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            extension=".docx",
            handler=_handler,
            availability_check=lambda: (True, None),
        )

        monkeypatch.setattr(block_registry, "get_exporter", lambda *_args, **_kwargs: exporter)
        monkeypatch.setattr(block_registry, "check_exporter_availability", lambda *_args, **_kwargs: (True, None))

        resp = await client.get(
            f"/api/artifacts/{test_artifact.id}/export/docx",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 500
        assert resp.json()["detail"] == "Export failed"
