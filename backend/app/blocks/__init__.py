"""
Plot Blocks
===========
Extensible block system for artifact types, exporters, chat actions, and more.

Usage:
    from app.blocks import block_registry
    block_registry.get_artifact_schema("spreadsheet")
"""

from app.blocks.registry import (
    BlockRegistry,
    ArtifactTypeBlock,
    ExporterBlock,
    ChatActionBlock,
    ArtifactGeneratorBlock,
)

# Singleton registry — import this everywhere
block_registry = BlockRegistry()
