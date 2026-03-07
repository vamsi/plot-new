"""Tests for property endpoints (/api/plots/{plot_id}/properties, /api/properties/{id}, etc.)."""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.models.plot import Plot
from app.models.task import Task, TaskActivity
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole, PropertyType
from tests.conftest import auth_headers


# =============================================================================
# Helpers
# =============================================================================


async def _create_property_via_api(
    client: AsyncClient, plot_id: uuid.UUID, user: User, **overrides
) -> dict:
    """Create a property definition through the API and return the response body."""
    slug = f"prop-{uuid.uuid4().hex[:8]}"
    payload = {
        "name": "Test Property",
        "slug": slug,
        "property_type": "text",
        **overrides,
    }
    resp = await client.post(
        f"/api/plots/{plot_id}/properties",
        json=payload,
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, f"Expected 201, got {resp.status_code}: {resp.text}"
    return resp.json()


async def _create_select_property_via_api(
    client: AsyncClient, plot_id: uuid.UUID, user: User
) -> dict:
    """Create a select property with initial options."""
    slug = f"sel-{uuid.uuid4().hex[:8]}"
    payload = {
        "name": "Priority Level",
        "slug": slug,
        "property_type": "select",
        "options": [
            {"value": "low", "label": "Low", "color": "#10B981"},
            {"value": "medium", "label": "Medium", "color": "#F59E0B"},
            {"value": "high", "label": "High", "color": "#EF4444"},
        ],
    }
    resp = await client.post(
        f"/api/plots/{plot_id}/properties",
        json=payload,
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, f"Expected 201, got {resp.status_code}: {resp.text}"
    return resp.json()


# =============================================================================
# GET /api/plots/{plot_id}/properties -- list properties
# =============================================================================


class TestListProperties:
    """Tests for listing property definitions."""

    async def test_list_properties_empty(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """A plot with no custom properties returns a list (may include system props)."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/properties",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    async def test_list_properties_returns_created(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Created properties appear in the list."""
        prop = await _create_property_via_api(client, test_plot.id, test_user, name="Custom Prop")

        resp = await client.get(
            f"/api/plots/{test_plot.id}/properties",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        prop_ids = [p["id"] for p in resp.json()]
        assert prop["id"] in prop_ids

    async def test_list_properties_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot list properties."""
        resp = await client.get(
            f"/api/plots/{test_plot.id}/properties",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# POST /api/plots/{plot_id}/properties -- create property
# =============================================================================


class TestCreateProperty:
    """Tests for creating property definitions."""

    async def test_create_text_property(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a text property returns 201."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Description Field",
            property_type="text",
        )
        assert prop["name"] == "Description Field"
        assert prop["property_type"] == "text"
        assert prop["plot_id"] == str(test_plot.id)
        assert prop["is_system"] is False

    async def test_create_select_property_with_options(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Creating a select property with inline options returns them."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)
        assert prop["property_type"] == "select"
        assert len(prop["options"]) == 3
        labels = [o["label"] for o in prop["options"]]
        assert "Low" in labels
        assert "Medium" in labels
        assert "High" in labels

    async def test_create_property_non_member(
        self, client: AsyncClient, other_user: User, test_plot: Plot
    ):
        """A non-member cannot create properties."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/properties",
            json={"name": "Hacked", "slug": "hacked", "property_type": "text"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404

    async def test_create_property_unauthenticated(
        self, client: AsyncClient, test_plot: Plot
    ):
        """Unauthenticated requests return 401."""
        resp = await client.post(
            f"/api/plots/{test_plot.id}/properties",
            json={"name": "Nope", "slug": "nope", "property_type": "text"},
        )
        assert resp.status_code == 401


# =============================================================================
# PATCH /api/properties/{property_id} -- update property
# =============================================================================


class TestUpdateProperty:
    """Tests for updating a property definition."""

    async def test_update_property_name(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can update a property's name."""
        prop = await _create_property_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/properties/{prop['id']}",
            json={"name": "Renamed Property"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Renamed Property"

    async def test_update_property_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot update a property."""
        prop = await _create_property_via_api(client, test_plot.id, test_user)

        resp = await client.patch(
            f"/api/properties/{prop['id']}",
            json={"name": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# DELETE /api/properties/{property_id} -- delete property
# =============================================================================


class TestDeleteProperty:
    """Tests for deleting a property definition."""

    async def test_delete_property(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can delete a property."""
        prop = await _create_property_via_api(client, test_plot.id, test_user)

        resp = await client.delete(
            f"/api/properties/{prop['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        # Verify it is gone
        resp2 = await client.get(
            f"/api/properties/{prop['id']}",
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 404

    async def test_delete_property_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot delete a property."""
        prop = await _create_property_via_api(client, test_plot.id, test_user)

        resp = await client.delete(
            f"/api/properties/{prop['id']}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# POST /api/properties/{property_id}/options -- add option
# =============================================================================


class TestAddOption:
    """Tests for adding options to a select property."""

    async def test_add_option_success(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can add an option to a select property."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)

        resp = await client.post(
            f"/api/properties/{prop['id']}/options",
            json={"value": "critical", "label": "Critical", "color": "#DC2626"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["label"] == "Critical"
        assert body["value"] == "critical"
        assert body["property_id"] == prop["id"]

    async def test_add_option_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot add options."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)

        resp = await client.post(
            f"/api/properties/{prop['id']}/options",
            json={"value": "hacked", "label": "Hacked"},
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PATCH /api/options/{option_id} -- update option
# =============================================================================


class TestUpdateOption:
    """Tests for updating a select option."""

    async def test_update_option_label(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can update an option's label."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)
        option_id = prop["options"][0]["id"]

        resp = await client.patch(
            f"/api/options/{option_id}",
            json={"label": "Very Low"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["label"] == "Very Low"

    async def test_update_option_color(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can update an option's color."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)
        option_id = prop["options"][0]["id"]

        resp = await client.patch(
            f"/api/options/{option_id}",
            json={"color": "#000000"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["color"] == "#000000"


# =============================================================================
# DELETE /api/options/{option_id} -- delete option
# =============================================================================


class TestDeleteOption:
    """Tests for deleting a select option."""

    async def test_delete_option(
        self, client: AsyncClient, test_user: User, test_plot: Plot
    ):
        """Owner can delete an option."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)
        option_id = prop["options"][0]["id"]

        resp = await client.delete(
            f"/api/options/{option_id}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

    async def test_delete_option_non_member(
        self, client: AsyncClient, test_user: User, other_user: User, test_plot: Plot
    ):
        """A non-member cannot delete an option."""
        prop = await _create_select_property_via_api(client, test_plot.id, test_user)
        option_id = prop["options"][0]["id"]

        resp = await client.delete(
            f"/api/options/{option_id}",
            headers=auth_headers(other_user),
        )
        assert resp.status_code == 404


# =============================================================================
# PUT /api/tasks/{task_id}/properties/{property_id} -- set value
# =============================================================================


class TestSetPropertyValue:
    """Tests for setting property values on tasks."""

    async def test_set_text_value(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task
    ):
        """Owner can set a text property value on a task."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Notes",
            property_type="text",
        )

        resp = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "Some notes here"},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["value_text"] == "Some notes here"
        assert body["property_id"] == prop["id"]

    async def test_set_number_value(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task
    ):
        """Owner can set a number property value on a task."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Story Points",
            property_type="number",
        )

        resp = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_number": 5.0},
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 200
        assert resp.json()["value_number"] == 5.0

    async def test_set_value_upserts(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task
    ):
        """Setting a value twice updates instead of creating duplicate."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Effort",
            property_type="text",
        )

        # First set
        resp1 = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "First"},
            headers=auth_headers(test_user),
        )
        assert resp1.status_code == 200

        # Second set (upsert)
        resp2 = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "Second"},
            headers=auth_headers(test_user),
        )
        assert resp2.status_code == 200
        assert resp2.json()["value_text"] == "Second"

    async def test_setting_same_value_twice_does_not_add_second_activity(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        test_plot: Plot,
        test_task: Task,
    ):
        """Repeating the same property value should not append another activity row."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Stable Notes",
            property_type="text",
        )

        first = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "No change"},
            headers=auth_headers(test_user),
        )
        assert first.status_code == 200

        first_count = await db.execute(
            select(TaskActivity).where(TaskActivity.task_id == test_task.id)
        )
        assert len(first_count.scalars().all()) == 1

        second = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "No change"},
            headers=auth_headers(test_user),
        )
        assert second.status_code == 200

        second_count = await db.execute(
            select(TaskActivity).where(TaskActivity.task_id == test_task.id)
        )
        assert len(second_count.scalars().all()) == 1


# =============================================================================
# DELETE /api/tasks/{task_id}/properties/{property_id} -- clear value
# =============================================================================


class TestClearPropertyValue:
    """Tests for clearing property values on tasks."""

    async def test_clear_text_value(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task
    ):
        """Owner can clear a property value on a task."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Temp Notes",
            property_type="text",
        )

        # Set a value first
        await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            json={"value_text": "To be cleared"},
            headers=auth_headers(test_user),
        )

        # Clear it
        resp = await client.delete(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

    async def test_clear_nonexistent_value_succeeds(
        self, client: AsyncClient, test_user: User, test_plot: Plot, test_task: Task
    ):
        """Clearing a value that was never set still returns 204."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Never Set",
            property_type="text",
        )

        resp = await client.delete(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

    async def test_clear_nonexistent_value_does_not_add_activity(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        test_plot: Plot,
        test_task: Task,
    ):
        """Clearing a value that does not exist should not create activity noise."""
        prop = await _create_property_via_api(
            client, test_plot.id, test_user,
            name="Still Empty",
            property_type="text",
        )

        resp = await client.delete(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}",
            headers=auth_headers(test_user),
        )
        assert resp.status_code == 204

        activities = await db.execute(
            select(TaskActivity).where(TaskActivity.task_id == test_task.id)
        )
        assert activities.scalars().all() == []


class TestMultiSelectActivityNoise:
    """Tests that multi-select no-ops do not create duplicate activity rows."""

    async def test_setting_same_multi_select_values_twice_does_not_add_activity(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        test_plot: Plot,
        test_task: Task,
    ):
        prop = await _create_property_via_api(
            client,
            test_plot.id,
            test_user,
            name="Tags",
            property_type="multi_select",
            options=[
                {"value": "alpha", "label": "Alpha", "color": "#111111"},
                {"value": "beta", "label": "Beta", "color": "#222222"},
            ],
        )
        option_ids = [prop["options"][0]["id"], prop["options"][1]["id"]]

        first = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}/multi",
            json={"option_ids": option_ids},
            headers=auth_headers(test_user),
        )
        assert first.status_code == 200

        first_count = await db.execute(
            select(TaskActivity).where(TaskActivity.task_id == test_task.id)
        )
        assert len(first_count.scalars().all()) == 1

        second = await client.put(
            f"/api/tasks/{test_task.id}/properties/{prop['id']}/multi",
            json={"option_ids": list(reversed(option_ids))},
            headers=auth_headers(test_user),
        )
        assert second.status_code == 200

        second_count = await db.execute(
            select(TaskActivity).where(TaskActivity.task_id == test_task.id)
        )
        assert len(second_count.scalars().all()) == 1
