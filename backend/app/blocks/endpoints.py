"""
Block API Endpoints
===================
Exposes the block registry to the frontend.
"""

from fastapi import APIRouter, Depends

from app.core.auth_context import AuthContext, require_auth
from app.blocks import block_registry

router = APIRouter(prefix="/blocks", tags=["blocks"])


@router.get("/artifact-types")
async def list_artifact_types(
    auth: AuthContext = Depends(require_auth),
):
    """List all registered artifact types with their config and render info."""
    types = []
    for block in block_registry.get_all_artifact_types():
        entry = {
            "type_key": block.type_key,
            "label": block.label,
            "color": block.color,
            "icon": block.icon,
            "has_schema": block.schema is not None,
            "render_config": block.render_config,
            "is_builtin": block.enum_value is not None,
        }
        types.append(entry)
    return types


@router.get("/exporters")
async def list_exporters(
    auth: AuthContext = Depends(require_auth),
    artifact_type: str | None = None,
):
    """List available exporters, optionally filtered by artifact type."""
    if artifact_type:
        exporters = block_registry.get_available_exporters(artifact_type)
    else:
        # Collect all exporters
        seen = set()
        exporters = []
        for block in block_registry.get_all_artifact_types():
            for exp in block_registry.get_available_exporters(block.type_key):
                key = (exp.artifact_type, exp.format_key)
                if key not in seen:
                    seen.add(key)
                    exporters.append(exp)

    return [
        {
            "artifact_type": e.artifact_type,
            "format_key": e.format_key,
            "label": e.label,
            "mime_type": e.mime_type,
            "extension": e.extension,
        }
        for e in exporters
    ]
