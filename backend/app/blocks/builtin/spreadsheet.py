"""Built-in block: Spreadsheet artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class SpreadsheetContent(BaseModel):
    """Structured content for spreadsheet artifacts."""
    headers: list[str] = Field(description="Column headers")
    rows: list[list[str]] = Field(description="Data rows, each row matches headers length")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    headers = content.get("headers", [])
    rows = content.get("rows", [])
    return {
        "headers": headers[:4],
        "rows": [r[:4] for r in rows[:3]],
        "total_rows": len(rows),
    }


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: SPREADSHEET
Return a JSON object with "headers" (list of strings) and "rows" (list of lists of strings).

REQUIREMENTS:
- Include 8-20 rows of realistic data relevant to this specific project
- Headers should be domain-specific: "Vendor Name", "Monthly Cost ($)", "Contract End Date" — NOT "Column A", "Item"
- Include variety in the data: mix of statuses, priorities, completion states, price ranges
- Numbers must be realistic for the context (use $1,247 not $1,000; use 3.5 hours not 5 hours)
- Include calculated/summary columns where useful (totals, percentages, status indicators)
- Each row should represent a distinct, realistic item — no "Example 1", "Sample A"
- String values in rows — format numbers as strings (e.g., "$1,247", "85%", "3.5h")"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="spreadsheet",
    label="Spreadsheet",
    color="#10B981",
    icon="table",
    schema=SpreadsheetContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="spreadsheet",
)
