"""
MCP Tool Format Converters
===========================
Convert MCPToolDefinition lists to Anthropic and OpenAI tool formats.
"""

from app.ai.mcp.client import MCPToolDefinition


def mcp_tools_to_anthropic(tools: list[MCPToolDefinition]) -> list[dict]:
    """Convert MCP tools to Anthropic tool_use format."""
    return [
        {
            "name": tool.name,
            "description": f"[{tool.server_name}] {tool.description}",
            "input_schema": tool.input_schema or {"type": "object", "properties": {}},
        }
        for tool in tools
    ]


def mcp_tools_to_openai(tools: list[MCPToolDefinition]) -> list[dict]:
    """Convert MCP tools to OpenAI function calling format."""
    return [
        {
            "type": "function",
            "function": {
                "name": tool.name,
                "description": f"[{tool.server_name}] {tool.description}",
                "parameters": tool.input_schema or {"type": "object", "properties": {}},
            },
        }
        for tool in tools
    ]
