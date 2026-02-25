"""Built-in block: Document artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class DocumentSection(BaseModel):
    """A section within a generated document."""
    heading: str = Field(description="Section heading")
    content: str = Field(description="Section content in markdown")


class DocumentContent(BaseModel):
    """Structured content for document artifacts."""
    sections: list[DocumentSection] = Field(description="Document sections with heading + content")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    sections = content.get("sections", [])
    preview_sections = []
    for s in sections[:2]:
        preview_sections.append({
            "heading": s.get("heading", ""),
            "content": (s.get("content", "") or "")[:200],
        })
    return {"sections": preview_sections, "total_sections": len(sections)}


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: DOCUMENT
Return a JSON object with "sections" (list of objects, each with "heading" and "content" strings).

REQUIREMENTS:
- Generate 4-8 substantive sections that thoroughly cover the topic
- Each section's content should be 100-300 words using FULL markdown:
  - Use **bold** for emphasis, bullet lists for items, numbered lists for steps
  - Use sub-headings (### ) within sections for complex topics
  - Use tables where comparison or structured data helps
  - Use > blockquotes for key callouts or important notes
- First section should be an Overview or Executive Summary
- Last section should be Next Steps or Action Items with concrete tasks
- Section headings must be specific: "Q2 Launch Timeline" not just "Timeline"
- Content must be specific to THIS project — reference actual details from the context"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="document",
    label="Document",
    color="#3B82F6",
    icon="file-text",
    schema=DocumentContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="document",
)
