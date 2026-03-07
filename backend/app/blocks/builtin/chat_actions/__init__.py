"""
Built-in Chat Actions
=====================
Each action is extracted from engine._execute_chat_action into its own module.
"""

from app.blocks import block_registry
from app.blocks.registry import ChatActionBlock


def register_all():
    """Register all built-in chat actions."""
    from app.blocks.builtin.chat_actions.update_status import handler as update_status_handler
    from app.blocks.builtin.chat_actions.update_priority import handler as update_priority_handler
    from app.blocks.builtin.chat_actions.toggle_checklist_item import handler as toggle_checklist_handler
    from app.blocks.builtin.chat_actions.add_checklist_item import handler as add_checklist_handler
    from app.blocks.builtin.chat_actions.update_description import handler as update_description_handler
    from app.blocks.builtin.chat_actions.generate_artifact import handler as generate_artifact_handler
    from app.blocks.builtin.chat_actions.update_due_date import handler as update_due_date_handler
    from app.blocks.builtin.chat_actions.post_comment import handler as post_comment_handler

    block_registry.register_chat_action(ChatActionBlock(
        action_name="update_status",
        description="Change task status",
        handler=update_status_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="update_priority",
        description="Change task priority",
        handler=update_priority_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="toggle_checklist_item",
        description="Toggle a checklist item",
        handler=toggle_checklist_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="add_checklist_item",
        description="Add a new checklist item",
        handler=add_checklist_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="update_description",
        description="Update the task description",
        handler=update_description_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="generate_artifact",
        description="Generate an artifact document",
        handler=generate_artifact_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="update_due_date",
        description="Set or update the due date",
        handler=update_due_date_handler,
    ))
    block_registry.register_chat_action(ChatActionBlock(
        action_name="post_comment",
        description="Post a visible comment on the task",
        handler=post_comment_handler,
    ))
