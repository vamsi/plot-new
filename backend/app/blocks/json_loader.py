"""
JSON Block Loader
=================
Reads .json block files from the community directory and converts them
into registered ArtifactTypeBlock entries.

A JSON block defines:
- type_key, label, color, icon
- schema (field definitions → dynamically generated Pydantic model)
- prompt (used as prompt_instructions)
- preview config (declarative rules for preview extraction)
- render config (passed to frontend generic renderer)
"""

import json
import logging
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field, create_model

from app.blocks import block_registry
from app.blocks.registry import ArtifactTypeBlock

logger = logging.getLogger("app.blocks.json_loader")

# Community blocks directory
COMMUNITY_DIR = Path(__file__).parent / "community"


# =============================================================================
# SCHEMA GENERATION
# =============================================================================

# Map JSON type strings → Python types for Pydantic
_TYPE_MAP: dict[str, type] = {
    "string": str,
    "int": int,
    "float": float,
    "bool": bool,
    "number": float,
}


def _json_field_to_annotation(field_def: dict) -> tuple[type, Any]:
    """Convert a JSON field definition to a (type, Field) tuple for create_model."""
    field_type_str = field_def.get("type", "string")
    label = field_def.get("label", "")

    if field_type_str == "list":
        items = field_def.get("items")
        if isinstance(items, str):
            item_type = _TYPE_MAP.get(items, str)
            return (list[item_type], Field(default_factory=list, description=label))
        elif isinstance(items, dict):
            # Nested object list — create a sub-model
            sub_fields = {}
            for sub_name, sub_def in items.items():
                sub_fields[sub_name] = _json_field_to_annotation(sub_def)
            sub_model = create_model(f"_{label.replace(' ', '')}Item", **sub_fields)
            return (list[sub_model], Field(default_factory=list, description=label))
        else:
            return (list[str], Field(default_factory=list, description=label))
    else:
        py_type = _TYPE_MAP.get(field_type_str, str)
        default = field_def.get("default", ...)
        if default is ...:
            return (py_type, Field(description=label))
        return (py_type, Field(default=default, description=label))


def build_pydantic_model(type_key: str, schema_def: dict) -> type[BaseModel]:
    """Build a Pydantic model dynamically from a JSON schema definition."""
    fields = {}
    for field_name, field_def in schema_def.items():
        fields[field_name] = _json_field_to_annotation(field_def)

    model_name = "".join(w.capitalize() for w in type_key.split("_")) + "Content"
    return create_model(model_name, **fields)


# =============================================================================
# PREVIEW BUILDER GENERATION
# =============================================================================

def build_preview_from_config(config: dict):
    """Create a preview builder function from declarative preview config."""
    show_fields = config.get("show_fields", [])
    list_field = config.get("list_field")
    list_limit = config.get("list_limit", 3)

    def preview_builder(content: dict) -> dict | None:
        preview = {}
        for field in show_fields:
            if field in content:
                val = content[field]
                if isinstance(val, str):
                    preview[field] = val[:200]
                else:
                    preview[field] = val
        if list_field and list_field in content:
            items = content[list_field]
            if isinstance(items, list):
                preview[list_field] = items[:list_limit]
                preview[f"total_{list_field}"] = len(items)
        return preview if preview else None

    return preview_builder


# =============================================================================
# LOADER
# =============================================================================

def load_block_from_json(file_path: Path) -> ArtifactTypeBlock | None:
    """Load a single JSON block file and return an ArtifactTypeBlock."""
    try:
        with open(file_path) as f:
            data = json.load(f)
    except (json.JSONDecodeError, OSError) as e:
        logger.warning("Failed to load block from %s: %s", file_path, e)
        return None

    type_key = data.get("type_key")
    if not type_key:
        logger.warning("Block file %s missing type_key", file_path)
        return None

    # Build Pydantic model from schema
    schema_def = data.get("schema")
    pydantic_model = None
    json_schema = None
    if schema_def:
        try:
            pydantic_model = build_pydantic_model(type_key, schema_def)
            json_schema = schema_def
        except Exception as e:
            logger.warning("Failed to build model for %s: %s", type_key, e)

    # Build preview function from config
    preview_config = data.get("preview")
    preview_builder = None
    if preview_config:
        preview_builder = build_preview_from_config(preview_config)

    return ArtifactTypeBlock(
        type_key=type_key,
        label=data.get("label", type_key.replace("_", " ").title()),
        color=data.get("color", "#6B7280"),
        icon=data.get("icon", "file"),
        schema=pydantic_model,
        json_schema=json_schema,
        prompt_instructions=data.get("prompt", ""),
        preview_builder=preview_builder,
        preview_config=preview_config,
        render_config=data.get("render"),
        enum_value=None,  # JSON-defined blocks always use CUSTOM
    )


def load_community_blocks():
    """Scan the community directory for JSON block files and register them."""
    if not COMMUNITY_DIR.exists():
        logger.debug("Community blocks directory not found: %s", COMMUNITY_DIR)
        return

    count = 0
    for json_file in sorted(COMMUNITY_DIR.glob("*.json")):
        block = load_block_from_json(json_file)
        if block:
            block_registry.register_artifact_type(block)
            count += 1
            logger.info("Loaded community block: %s from %s", block.type_key, json_file.name)

    if count:
        logger.info("Loaded %d community blocks", count)
