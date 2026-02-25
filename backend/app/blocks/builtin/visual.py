"""Built-in block: Visual artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class VisualContent(BaseModel):
    """Structured content for visual/diagram artifacts."""
    description: str = Field(description="Description of the visual")
    layout: str = Field(description="Layout type (e.g., 'flowchart', 'grid', 'hierarchy')")
    elements: list[dict] = Field(default_factory=list, description="Visual elements")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    return {
        "description": (content.get("description", "") or "")[:200],
        "layout": content.get("layout", ""),
        "element_count": len(content.get("elements", [])),
    }


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: VISUAL
Return a JSON object with "description" (string), "layout" (string), and "elements" (list of dicts).

REQUIREMENTS:
- Description should be 2-3 sentences explaining what this visual represents and its purpose
- Layout should specify the type: "flowchart", "grid", "hierarchy", "timeline", "diagram", "wireframe"
- Elements should be a detailed list of components, each with:
  - "label": Display text
  - "type": Element type (box, arrow, circle, connector, section, etc.)
  - "position": Relative position or connection info
  - Any relevant metadata (color, size, connections)
- Include enough elements to make the visual meaningful (6-15 elements)
- Elements should connect logically to tell a story or show a process"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="visual",
    label="Visual",
    color="#EC4899",
    icon="image",
    schema=VisualContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="visual",
)
