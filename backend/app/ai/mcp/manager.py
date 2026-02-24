"""
MCP Manager
============
Connection pool and tool aggregator for MCP servers.
Manages per-user MCP client connections with lazy initialization.
"""

import logging
import time
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.mcp.client import MCPClient, MCPServerConfig, MCPToolDefinition

logger = logging.getLogger("app.ai.mcp.manager")

MAX_MCP_SERVERS_PER_USER = 10
# How long to cache the "no MCP servers" result to skip DB queries (seconds)
_NO_MCP_CACHE_TTL = 60


class MCPManager:
    """Singleton that manages MCP server connections per user."""

    def __init__(self):
        # user_id → {instance_id → MCPClient}
        self._cache: dict[UUID, dict[UUID, MCPClient]] = {}
        # user_id → timestamp of last "no instances" result (avoids repeated DB queries)
        self._no_mcp_cache: dict[UUID, float] = {}

    async def get_tools_for_user(
        self, db: AsyncSession, user_id: UUID
    ) -> list[MCPToolDefinition]:
        """Get all MCP tools available to a user.

        Queries IntegrationInstance where provider.category == "mcp" and is_active.
        Lazy-connects to servers and caches connections.
        Returns [] if no MCP servers configured (zero overhead).
        """
        # Fast path: if user already has cached tool connections, return them
        if user_id in self._cache:
            user_cache = self._cache[user_id]
            cached_tools = []
            for client in user_cache.values():
                if client.tools:
                    cached_tools.extend(client.tools)
            if cached_tools:
                return cached_tools

        # Fast path: skip DB query if we recently confirmed no MCP servers
        no_mcp_ts = self._no_mcp_cache.get(user_id)
        if no_mcp_ts and (time.time() - no_mcp_ts) < _NO_MCP_CACHE_TTL:
            return []

        from app.models.integration_instance import IntegrationInstance
        from app.models.integration_provider import IntegrationProvider

        # Query active MCP instances for this user
        result = await db.execute(
            select(IntegrationInstance)
            .join(IntegrationProvider, IntegrationInstance.provider_id == IntegrationProvider.id)
            .where(
                IntegrationInstance.user_id == user_id,
                IntegrationInstance.is_active == True,
                IntegrationProvider.category == "mcp",
            )
            .options(selectinload(IntegrationInstance.provider))
            .limit(MAX_MCP_SERVERS_PER_USER)
        )
        instances = result.scalars().all()

        if not instances:
            self._no_mcp_cache[user_id] = time.time()
            return []

        # Get or create user cache
        user_cache = self._cache.setdefault(user_id, {})

        # Collect tools from all servers
        all_tools: list[MCPToolDefinition] = []
        for inst in instances:
            instance_id = inst.id
            config = inst.config or {}

            # Check if we have a cached, connected client
            if instance_id in user_cache:
                client = user_cache[instance_id]
                if client.tools:
                    all_tools.extend(client.tools)
                    continue

            # Build config and connect
            server_url = config.get("server_url", "")
            if not server_url:
                continue

            auth_headers = {}
            oauth_access_token = config.get("oauth_access_token")  # encrypted
            auth_token = config.get("auth_token")  # static/manual

            if oauth_access_token:
                # OAuth token — decrypt and check expiry
                from app.core.crypto import decrypt_token
                try:
                    token = decrypt_token(oauth_access_token)
                    # Auto-refresh if expired
                    expires_at = config.get("oauth_token_expires_at")
                    if expires_at and time.time() > expires_at:
                        token = await self._refresh_oauth_token(inst, db)
                    auth_headers["Authorization"] = f"Bearer {token}"
                except Exception as e:
                    logger.warning(f"[MCPManager] OAuth token decrypt/refresh failed for {instance_id}: {e}")
                    inst.last_error = f"OAuth token error: {e}"
                    try:
                        await db.commit()
                    except Exception:
                        pass
                    continue
            elif auth_token:
                header_name = config.get("auth_header_name", "Authorization")
                header_prefix = config.get("auth_header_prefix", "Bearer")
                auth_headers[header_name] = f"{header_prefix} {auth_token}"

            transport = config.get("transport", "streamable_http")

            # Try configured transport, then fallback to the other
            alt_transport = "sse" if transport == "streamable_http" else "streamable_http"
            connected = False

            for t in [transport, alt_transport]:
                mcp_config_t = MCPServerConfig(
                    server_url=server_url,
                    name=inst.name or inst.provider.name if inst.provider else "MCP Server",
                    auth_headers=auth_headers,
                    timeout_seconds=float(config.get("timeout_seconds", 30)),
                    transport=t,
                )
                client = MCPClient(mcp_config_t)
                try:
                    tools = await client.connect()
                    user_cache[instance_id] = client
                    all_tools.extend(tools)
                    # Persist detected transport if different from stored
                    if t != transport:
                        new_config = dict(config)
                        new_config["transport"] = t
                        inst.config = new_config
                        try:
                            await db.commit()
                        except Exception:
                            pass
                    connected = True
                    break
                except Exception as e:
                    logger.debug(f"[MCPManager] Transport {t} failed for {instance_id}: {e}")
                    await client.disconnect()

            if not connected:
                logger.warning(f"[MCPManager] All transports failed for instance {instance_id}")
                inst.error_count = (inst.error_count or 0) + 1
                inst.last_error = "Connection failed with both streamable_http and SSE transports"
                try:
                    await db.commit()
                except Exception:
                    pass

        return all_tools

    async def call_tool(
        self, user_id: UUID, tool_name: str, arguments: dict
    ) -> dict:
        """Execute a tool call, routing to the correct MCP server.

        Returns result dict. On failure, returns error dict for LLM to handle.
        """
        user_cache = self._cache.get(user_id, {})

        # Find the client that owns this tool
        for client in user_cache.values():
            for tool in client.tools:
                if tool.name == tool_name:
                    return await client.call_tool(tool_name, arguments)

        return {
            "is_error": True,
            "content": f"Tool '{tool_name}' not found in any connected MCP server",
        }

    async def _refresh_oauth_token(
        self, inst, db: AsyncSession
    ) -> str:
        """Refresh an expired OAuth token and persist new tokens."""
        from app.core.crypto import encrypt_token, decrypt_token
        from app.ai.mcp.oauth import refresh_access_token, OAuthServerMetadata

        config = inst.config or {}
        refresh_token_enc = config.get("oauth_refresh_token")
        if not refresh_token_enc:
            raise ValueError("No refresh token available")

        refresh_token = decrypt_token(refresh_token_enc)
        oauth_server_url = config.get("oauth_server_url", "")
        client_id = config.get("oauth_client_id", "")

        # Reconstruct minimal metadata for the token endpoint
        # We stored the token_endpoint directly in config
        token_endpoint = config.get("oauth_token_endpoint", "")
        if not token_endpoint:
            raise ValueError("No token endpoint stored for refresh")

        metadata = OAuthServerMetadata(
            authorization_endpoint="",  # not needed for refresh
            token_endpoint=token_endpoint,
        )

        token_resp = await refresh_access_token(
            metadata=metadata,
            refresh_token=refresh_token,
            client_id=client_id,
            client_secret=config.get("oauth_client_secret"),
        )

        # Update stored tokens
        new_config = dict(config)
        new_config["oauth_access_token"] = encrypt_token(token_resp.access_token)
        if token_resp.refresh_token:
            new_config["oauth_refresh_token"] = encrypt_token(token_resp.refresh_token)
        if token_resp.expires_in:
            new_config["oauth_token_expires_at"] = time.time() + token_resp.expires_in

        inst.config = new_config
        inst.last_error = None
        await db.commit()

        logger.info(f"[MCPManager] Refreshed OAuth token for instance {inst.id}")
        return token_resp.access_token

    async def invalidate_user(self, user_id: UUID):
        """Disconnect and clear all cached connections for a user."""
        user_cache = self._cache.pop(user_id, {})
        self._no_mcp_cache.pop(user_id, None)
        for client in user_cache.values():
            await client.disconnect()
        logger.info(f"[MCPManager] Invalidated {len(user_cache)} connections for user {user_id}")

    async def test_connection(
        self, server_url: str, auth_headers: dict[str, str] | None = None,
        transport: str | None = None,
    ) -> list[MCPToolDefinition]:
        """One-shot: connect, discover tools, disconnect. For testing config.

        If transport is None, auto-detects by trying streamable_http first then SSE.
        """
        transports_to_try = [transport] if transport else ["streamable_http", "sse"]
        last_error: Exception | None = None

        for t in transports_to_try:
            config = MCPServerConfig(
                server_url=server_url,
                name="test",
                auth_headers=auth_headers or {},
                transport=t,
            )
            client = MCPClient(config)
            try:
                tools = await client.connect()
                return tools
            except Exception as e:
                last_error = e
                logger.debug(f"[MCPManager] test_connection failed with transport={t}: {e}")
            finally:
                await client.disconnect()

        raise last_error or RuntimeError("All transports failed")
