"""
Built-in Blocks
===============
Registers all built-in artifact types, chat actions, and exporters
with the global block_registry.

Import this module at startup to register all built-ins:
    import app.blocks.builtin
"""

from app.blocks import block_registry

# ── Artifact Types ──────────────────────────────────────────────────────

from app.blocks.builtin.spreadsheet import block as spreadsheet_block
from app.blocks.builtin.document import block as document_block
from app.blocks.builtin.checklist import block as checklist_block
from app.blocks.builtin.email import block as email_block
from app.blocks.builtin.code import block as code_block
from app.blocks.builtin.visual import block as visual_block

block_registry.register_artifact_type(spreadsheet_block)
block_registry.register_artifact_type(document_block)
block_registry.register_artifact_type(checklist_block)
block_registry.register_artifact_type(email_block)
block_registry.register_artifact_type(code_block)
block_registry.register_artifact_type(visual_block)

# ── Chat Actions ────────────────────────────────────────────────────────

from app.blocks.builtin.chat_actions import register_all as _register_chat_actions
_register_chat_actions()

# ── Exporters ───────────────────────────────────────────────────────────

from app.blocks.builtin.exporters import register_all as _register_exporters
_register_exporters()
