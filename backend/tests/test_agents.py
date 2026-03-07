"""Tests for Custom Agents CRUD, webhook, and access control."""
import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.custom_agent import CustomAgent
from app.models.plot import Plot
from app.models.user import User
from tests.conftest import auth_headers


# =============================================================================
# FIXTURES
# =============================================================================


@pytest_asyncio.fixture
async def test_agent(db: AsyncSession, test_plot: Plot, test_user: User) -> CustomAgent:
    """Create a custom agent scoped to test_plot."""
    import secrets
    agent = CustomAgent(
        id=uuid.uuid4(),
        name="Test Agent",
        description="A test agent",
        icon="\U0001f916",
        plot_ids=[str(test_plot.id)],
        created_by_id=test_user.id,
        instructions="You are a test agent.",
        enabled_tools=["create_task", "update_task_status"],
        webhook_token=secrets.token_urlsafe(32),
    )
    db.add(agent)
    await db.commit()
    await db.refresh(agent)
    return agent


@pytest_asyncio.fixture
async def global_agent(db: AsyncSession, test_user: User) -> CustomAgent:
    """Create a custom agent with no plots (all plots)."""
    import secrets
    agent = CustomAgent(
        id=uuid.uuid4(),
        name="Global Agent",
        description="Works across all plots",
        icon="\U0001f916",
        plot_ids=[],
        created_by_id=test_user.id,
        instructions="You are a global agent.",
        enabled_tools=["create_task"],
        webhook_token=secrets.token_urlsafe(32),
    )
    db.add(agent)
    await db.commit()
    await db.refresh(agent)
    return agent


# =============================================================================
# CRUD TESTS
# =============================================================================


@pytest.mark.asyncio
async def test_create_agent_with_plots(client: AsyncClient, test_user: User, test_plot: Plot):
    """Creating an agent with specific plots generates a webhook token."""
    resp = await client.post(
        "/api/agents",
        json={"name": "My Bot", "description": "Does stuff", "plot_ids": [str(test_plot.id)]},
        headers=auth_headers(test_user),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "My Bot"
    assert data["webhook_token"]
    assert data["webhook_url"]
    assert "/webhooks/agents/" in data["webhook_url"]
    assert str(test_plot.id) in data["plot_ids"]
    assert data["is_enabled"] is True
    assert data["execution_count"] == 0


@pytest.mark.asyncio
async def test_create_agent_all_plots(client: AsyncClient, test_user: User):
    """Creating an agent without plot_ids works (all plots)."""
    resp = await client.post(
        "/api/agents",
        json={"name": "Global Bot", "description": "Works everywhere"},
        headers=auth_headers(test_user),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Global Bot"
    assert data["plot_ids"] == []
    assert data["webhook_token"]


@pytest.mark.asyncio
async def test_list_agents(client: AsyncClient, test_user: User, test_agent: CustomAgent):
    """List agents returns agents owned by the user."""
    resp = await client.get("/api/agents", headers=auth_headers(test_user))
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) >= 1
    assert any(a["id"] == str(test_agent.id) for a in data)


@pytest.mark.asyncio
async def test_list_agents_includes_global(
    client: AsyncClient, test_user: User, global_agent: CustomAgent
):
    """List agents includes agents with empty plot_ids (global agents)."""
    resp = await client.get("/api/agents", headers=auth_headers(test_user))
    assert resp.status_code == 200
    data = resp.json()
    assert any(a["id"] == str(global_agent.id) for a in data)


@pytest.mark.asyncio
async def test_list_agents_filtered_by_plot(
    client: AsyncClient, test_user: User, test_agent: CustomAgent, test_plot: Plot
):
    """List agents with plot_id filter returns matching + global agents."""
    resp = await client.get(
        f"/api/agents?plot_id={test_plot.id}",
        headers=auth_headers(test_user),
    )
    assert resp.status_code == 200
    data = resp.json()
    # Should include agents that have this plot in their plot_ids or have no restrictions
    assert any(a["id"] == str(test_agent.id) for a in data)


@pytest.mark.asyncio
async def test_get_agent(client: AsyncClient, test_user: User, test_agent: CustomAgent):
    """Get agent detail."""
    resp = await client.get(f"/api/agents/{test_agent.id}", headers=auth_headers(test_user))
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Test Agent"
    assert data["enabled_tools"] == ["create_task", "update_task_status"]
    assert len(data["plot_ids"]) == 1
    assert len(data["plot_names"]) == 1


@pytest.mark.asyncio
async def test_get_global_agent(client: AsyncClient, test_user: User, global_agent: CustomAgent):
    """Get global agent detail shows empty plot_ids."""
    resp = await client.get(f"/api/agents/{global_agent.id}", headers=auth_headers(test_user))
    assert resp.status_code == 200
    data = resp.json()
    assert data["plot_ids"] == []
    assert data["plot_names"] == []
    assert data["name"] == "Global Agent"


@pytest.mark.asyncio
async def test_update_agent(client: AsyncClient, test_user: User, test_agent: CustomAgent):
    """Partial update works."""
    resp = await client.patch(
        f"/api/agents/{test_agent.id}",
        json={"name": "Updated Agent", "instructions": "New instructions"},
        headers=auth_headers(test_user),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Updated Agent"
    assert data["instructions"] == "New instructions"
    # Unchanged fields preserved
    assert data["description"] == "A test agent"


@pytest.mark.asyncio
async def test_delete_agent(client: AsyncClient, test_user: User, test_agent: CustomAgent):
    """Delete agent returns success."""
    resp = await client.delete(f"/api/agents/{test_agent.id}", headers=auth_headers(test_user))
    assert resp.status_code == 200
    assert resp.json()["deleted"] is True

    # Verify it's gone
    resp = await client.get(f"/api/agents/{test_agent.id}", headers=auth_headers(test_user))
    assert resp.status_code == 404


# =============================================================================
# WEBHOOK TESTS
# =============================================================================


@pytest.mark.asyncio
async def test_regenerate_webhook(client: AsyncClient, test_user: User, test_agent: CustomAgent):
    """Regenerate webhook returns a new token."""
    old_token = test_agent.webhook_token
    resp = await client.post(
        f"/api/agents/{test_agent.id}/regenerate-webhook",
        headers=auth_headers(test_user),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["webhook_token"] != old_token
    assert "/webhooks/agents/" in data["webhook_url"]


@pytest.mark.asyncio
async def test_webhook_trigger_returns_202(client: AsyncClient, test_agent: CustomAgent):
    """Public webhook endpoint returns accepted."""
    resp = await client.post(
        f"/api/webhooks/agents/{test_agent.webhook_token}",
        json={"event": "test", "data": {"foo": "bar"}},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "accepted"


@pytest.mark.asyncio
async def test_webhook_invalid_token_returns_404(client: AsyncClient):
    """Invalid webhook token returns 404."""
    resp = await client.post(
        "/api/webhooks/agents/invalid-token-that-does-not-exist",
        json={"event": "test"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_webhook_disabled_agent_returns_404(
    client: AsyncClient, db: AsyncSession, test_agent: CustomAgent
):
    """Disabled agent's webhook returns 404."""
    test_agent.is_enabled = False
    await db.commit()

    resp = await client.post(
        f"/api/webhooks/agents/{test_agent.webhook_token}",
        json={"event": "test"},
    )
    assert resp.status_code == 404


# =============================================================================
# ACCESS CONTROL
# =============================================================================


@pytest.mark.asyncio
async def test_other_user_cannot_access_agent(
    client: AsyncClient, other_user: User, test_agent: CustomAgent
):
    """Non-owner cannot access agent."""
    resp = await client.get(f"/api/agents/{test_agent.id}", headers=auth_headers(other_user))
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_collaborator_can_access_plot_scoped_agent(
    client: AsyncClient, other_user: User, test_agent: CustomAgent, collaborator
):
    """Collaborator can access agent that includes their plot."""
    resp = await client.get(f"/api/agents/{test_agent.id}", headers=auth_headers(other_user))
    assert resp.status_code == 200
