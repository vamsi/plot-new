"""
Block Registry
==============
Central registry for all block types: artifact types, exporters, chat actions,
and artifact generators.

Built-in blocks and JSON-declarative blocks have identical status.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Callable

from pydantic import BaseModel

logger = logging.getLogger("app.blocks.registry")


# =============================================================================
# BLOCK DATA CLASSES
# =============================================================================

@dataclass
class ArtifactTypeBlock:
    """Defines an artifact type (e.g. spreadsheet, document, meeting_notes)."""
    type_key: str                              # "spreadsheet"
    label: str                                 # "Spreadsheet"
    color: str                                 # "#10B981"
    icon: str                                  # "table"
    schema: type[BaseModel] | None = None      # Pydantic model (None for JSON-defined)
    json_schema: dict | None = None            # JSON Schema (for declarative blocks)
    prompt_instructions: str = ""              # Injected into ARTIFACT_SYSTEM prompt
    preview_builder: Callable[[dict], dict | None] | None = None
    preview_config: dict | None = None         # JSON preview config (for declarative blocks)
    render_config: list[dict] | None = None    # Frontend render config (for declarative blocks)
    enum_value: str | None = None              # Maps to ArtifactType enum, None → CUSTOM


@dataclass
class ExporterBlock:
    """Defines an artifact exporter (e.g. document → .docx)."""
    artifact_type: str                         # "document" or "*" for universal
    format_key: str                            # "docx", "xlsx", "pdf"
    label: str                                 # "Word Document"
    mime_type: str                             # "application/vnd.openxml..."
    extension: str                             # ".docx"
    handler: Callable[..., Any] | None = None  # async (content, metadata) -> bytes
    availability_check: Callable[[], tuple[bool, str | None]] | None = None


@dataclass
class ChatActionBlock:
    """Defines a chat action (e.g. update_status, generate_artifact)."""
    action_name: str
    description: str = ""                      # For LLM prompt injection
    handler: Callable[..., Any] | None = None  # async (db, task, plot, params, user_id) -> dict


@dataclass
class ArtifactGeneratorBlock:
    """Optional custom generator for blocks that need external APIs."""
    artifact_type: str                         # "ai_image", "ai_video"
    handler: Callable[..., Any] | None = None  # async (prompt, task_context, storage) -> dict


# =============================================================================
# REGISTRY
# =============================================================================

class BlockRegistry:
    """Central registry for all block types."""

    def __init__(self):
        self._artifact_types: dict[str, ArtifactTypeBlock] = {}
        self._exporters: dict[str, list[ExporterBlock]] = {}  # keyed by artifact_type
        self._chat_actions: dict[str, ChatActionBlock] = {}
        self._generators: dict[str, ArtifactGeneratorBlock] = {}

    # ── Artifact Types ──────────────────────────────────────────────────

    def register_artifact_type(self, block: ArtifactTypeBlock) -> None:
        if block.type_key in self._artifact_types:
            logger.warning("Overwriting artifact type: %s", block.type_key)
        self._artifact_types[block.type_key] = block
        logger.debug("Registered artifact type: %s", block.type_key)

    def get_artifact_type(self, type_key: str) -> ArtifactTypeBlock | None:
        return self._artifact_types.get(type_key)

    def get_artifact_schema(self, type_key: str) -> type[BaseModel] | None:
        block = self._artifact_types.get(type_key)
        return block.schema if block else None

    def get_artifact_instructions(self, type_key: str) -> str:
        block = self._artifact_types.get(type_key)
        if block:
            return block.prompt_instructions
        return ""

    def get_artifact_config(self, type_key: str) -> dict:
        block = self._artifact_types.get(type_key)
        if block:
            return {"label": block.label, "color": block.color, "icon": block.icon}
        return {"label": "Custom", "color": "#6B7280", "icon": "file"}

    def build_preview(self, type_key: str, content: dict) -> dict | None:
        block = self._artifact_types.get(type_key)
        if block and block.preview_builder:
            try:
                return block.preview_builder(content)
            except Exception:
                logger.debug("Failed to build preview for type=%s", type_key)
        return None

    def get_all_artifact_types(self) -> list[ArtifactTypeBlock]:
        return list(self._artifact_types.values())

    # ── Exporters ───────────────────────────────────────────────────────

    def register_exporter(self, block: ExporterBlock) -> None:
        if block.artifact_type not in self._exporters:
            self._exporters[block.artifact_type] = []
        self._exporters[block.artifact_type].append(block)
        logger.debug("Registered exporter: %s → %s", block.artifact_type, block.format_key)

    def get_exporters(self, artifact_type: str) -> list[ExporterBlock]:
        """Get all exporters for an artifact type, including universal ('*') exporters."""
        specific = self._exporters.get(artifact_type, [])
        universal = self._exporters.get("*", [])
        return specific + universal

    def check_exporter_availability(self, exporter: ExporterBlock) -> tuple[bool, str | None]:
        """Return exporter availability and optional reason."""
        if exporter.availability_check is None:
            return True, None
        try:
            return exporter.availability_check()
        except Exception:
            logger.exception("Exporter availability check failed: %s", exporter.format_key)
            return False, "Exporter is unavailable"

    def get_available_exporters(self, artifact_type: str) -> list[ExporterBlock]:
        """Get only exporters currently available in this runtime."""
        available: list[ExporterBlock] = []
        for exp in self.get_exporters(artifact_type):
            ok, _ = self.check_exporter_availability(exp)
            if ok:
                available.append(exp)
        return available

    def get_exporter(self, artifact_type: str, format_key: str) -> ExporterBlock | None:
        for exp in self.get_exporters(artifact_type):
            if exp.format_key == format_key:
                return exp
        return None

    # ── Chat Actions ────────────────────────────────────────────────────

    def register_chat_action(self, block: ChatActionBlock) -> None:
        if block.action_name in self._chat_actions:
            logger.warning("Overwriting chat action: %s", block.action_name)
        self._chat_actions[block.action_name] = block
        logger.debug("Registered chat action: %s", block.action_name)

    def get_chat_action(self, action_name: str) -> ChatActionBlock | None:
        return self._chat_actions.get(action_name)

    def get_chat_action_handler(self, action_name: str) -> Callable | None:
        block = self._chat_actions.get(action_name)
        return block.handler if block else None

    def get_all_chat_actions(self) -> list[ChatActionBlock]:
        return list(self._chat_actions.values())

    # ── Generators ──────────────────────────────────────────────────────

    def register_generator(self, block: ArtifactGeneratorBlock) -> None:
        self._generators[block.artifact_type] = block
        logger.debug("Registered generator: %s", block.artifact_type)

    def get_generator(self, artifact_type: str) -> ArtifactGeneratorBlock | None:
        return self._generators.get(artifact_type)
