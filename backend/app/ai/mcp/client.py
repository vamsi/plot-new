"""
MCP Client
==========
Wraps a single MCP server connection. Handles connect, tool discovery, and tool execution.
"""

import logging
import re
from dataclasses import dataclass, field
from typing import Any

try:
    from mcp import ClientSession
    from mcp.client.streamable_http import streamablehttp_client
    _MCP_IMPORT_ERROR: ModuleNotFoundError | None = None
except ModuleNotFoundError as exc:
    ClientSession = Any  # type: ignore[assignment]
    streamablehttp_client = None
    _MCP_IMPORT_ERROR = exc

logger = logging.getLogger("app.ai.mcp.client")


@dataclass
class MCPServerConfig:
    """Configuration for connecting to an MCP server."""
    server_url: str
    name: str
    auth_headers: dict[str, str] = field(default_factory=dict)
    timeout_seconds: float = 30.0
    transport: str = "streamable_http"  # "sse" or "streamable_http"


@dataclass
class MCPToolDefinition:
    """A discovered tool from an MCP server, with a namespaced name."""
    name: str  # Namespaced: {server_slug}__{original_name}
    server_name: str
    original_name: str
    description: str
    input_schema: dict


def _slugify(name: str) -> str:
    """Convert a server name to a slug for namespacing."""
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or "mcp"


class MCPClient:
    """Manages a single MCP server connection."""

    def __init__(self, config: MCPServerConfig):
        self.config = config
        self._slug = _slugify(config.name)
        self._tools: list[MCPToolDefinition] = []
        self._session: ClientSession | None = None
        self._streams = None

    @property
    def tools(self) -> list[MCPToolDefinition]:
        return self._tools

    async def connect(self) -> list[MCPToolDefinition]:
        """Connect to the MCP server and discover available tools."""
        if _MCP_IMPORT_ERROR is not None:
            raise RuntimeError(
                "MCP support is unavailable because the optional 'mcp' dependency is not installed"
            ) from _MCP_IMPORT_ERROR

        try:
            if self.config.transport == "sse":
                from mcp.client.sse import sse_client
                self._streams = sse_client(
                    url=self.config.server_url,
                    headers=self.config.auth_headers or {},
                    timeout=self.config.timeout_seconds,
                )
            else:
                self._streams = streamablehttp_client(
                    url=self.config.server_url,
                    headers=self.config.auth_headers or {},
                    timeout=self.config.timeout_seconds,
                )
            read_stream, write_stream, _ = await self._streams.__aenter__()

            self._session = ClientSession(read_stream, write_stream)
            await self._session.__aenter__()
            await self._session.initialize()

            # Discover tools
            tools_result = await self._session.list_tools()
            self._tools = []
            for tool in tools_result.tools:
                namespaced = f"{self._slug}__{tool.name}"
                # Handle both camelCase (inputSchema) and snake_case (input_schema) SDK versions
                schema = getattr(tool, "inputSchema", None) or getattr(tool, "input_schema", None)
                self._tools.append(MCPToolDefinition(
                    name=namespaced,
                    server_name=self.config.name,
                    original_name=tool.name,
                    description=tool.description or "",
                    input_schema=schema if isinstance(schema, dict) else {},
                ))

            logger.info(
                f"[MCP] Connected to '{self.config.name}' ({self.config.server_url}): "
                f"{len(self._tools)} tools discovered"
            )
            return self._tools

        except Exception as e:
            logger.warning(
                f"[MCP] Failed to connect to '{self.config.name}' "
                f"({self.config.server_url}): {type(e).__name__}: {e}"
            )
            await self.disconnect()
            raise

    async def call_tool(self, namespaced_name: str, arguments: dict) -> dict:
        """Execute a tool call on this server. Returns result dict."""
        if not self._session:
            raise RuntimeError(f"MCP client '{self.config.name}' is not connected")

        # Resolve namespaced name to original
        original_name = None
        for tool in self._tools:
            if tool.name == namespaced_name:
                original_name = tool.original_name
                break

        if original_name is None:
            return {"is_error": True, "content": f"Tool '{namespaced_name}' not found on server '{self.config.name}'"}

        try:
            result = await self._session.call_tool(original_name, arguments)

            # Convert result to dict
            content_parts = []
            for block in result.content:
                if hasattr(block, "text"):
                    content_parts.append(block.text)
                elif hasattr(block, "data"):
                    content_parts.append(str(block.data))
                else:
                    content_parts.append(str(block))

            return {
                "is_error": result.isError if hasattr(result, "isError") else False,
                "content": "\n".join(content_parts),
            }

        except Exception as e:
            logger.warning(
                f"[MCP] Tool call failed: {namespaced_name} on '{self.config.name}': "
                f"{type(e).__name__}: {e}"
            )
            return {"is_error": True, "content": f"Tool execution failed: {type(e).__name__}: {e}"}

    async def disconnect(self):
        """Clean up the connection."""
        try:
            if self._session:
                await self._session.__aexit__(None, None, None)
                self._session = None
            if self._streams:
                await self._streams.__aexit__(None, None, None)
                self._streams = None
        except Exception as e:
            logger.debug(f"[MCP] Disconnect cleanup for '{self.config.name}': {e}")
        self._tools = []
