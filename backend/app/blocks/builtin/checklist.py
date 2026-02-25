"""Built-in block: Checklist artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class ChecklistContentItem(BaseModel):
    """A single checklist item."""
    title: str = Field(description="The checklist item text")
    checked: bool = Field(default=False, description="Whether the item is checked")
    category: str | None = Field(default=None, description="Optional category/grouping")


class ChecklistContent(BaseModel):
    """Structured content for checklist artifacts."""
    items: list[ChecklistContentItem] = Field(description="Checklist items")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    items = content.get("items", [])
    return {
        "items": items[:4],
        "total_items": len(items),
        "checked_count": sum(1 for i in items if i.get("checked")),
    }


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: CHECKLIST
Return a JSON object with "items" (list of objects, each with "title", "checked" (boolean), "category" (string), and optionally "description" (string)).

REQUIREMENTS:
- Generate 10-25 items organized into 3-6 logical categories
- Item titles must be actionable and specific: "Confirm venue capacity for 200 attendees" NOT "Check venue"
- Categories should cover distinct aspects of the work (e.g., "Logistics", "Communications", "Budget", "Technical Setup")
- Order items within each category by logical execution sequence
- Set all items to checked: false (fresh checklist)
- Add a "description" field (1-2 sentences) for items that need clarification or have specific requirements
- Each category should have 3-6 items — avoid categories with just 1 item"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="checklist",
    label="Checklist",
    color="#F59E0B",
    icon="check-square",
    schema=ChecklistContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="checklist",
)
