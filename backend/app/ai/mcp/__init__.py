"""
MCP (Model Context Protocol) Client Integration
=================================================
Provides MCP client support for connecting AI agents to external tool servers.
"""

from app.ai.mcp.manager import MCPManager

# Module-level singleton
mcp_manager = MCPManager()

__all__ = ["MCPManager", "mcp_manager"]
