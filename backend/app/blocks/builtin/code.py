"""Built-in block: Code artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class CodeContent(BaseModel):
    """Structured content for code artifacts."""
    filename: str = Field(description="Suggested filename (e.g., 'script.py')")
    language: str = Field(description="Programming language (e.g., 'python', 'javascript')")
    content: str = Field(description="The code content")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    code_content = content.get("content", "")
    lines = code_content.split("\n") if code_content else []
    return {
        "filename": content.get("filename", ""),
        "language": content.get("language", ""),
        "preview_lines": lines[:5],
        "total_lines": len(lines),
    }


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: CODE
Return a JSON object with "filename" (string), "language" (string), and "content" (string with the full code).

REQUIREMENTS:
- Filename should be descriptive: "budget-tracker.py", "deploy-config.yaml" — NOT "script.py"
- Language should be the actual programming language or config format
- Code must be complete and functional — not a skeleton or pseudocode
- Include clear comments explaining key sections
- Use proper error handling and input validation where appropriate
- Follow language-specific conventions and best practices
- If it's a configuration file (YAML, JSON, TOML), include all necessary fields with realistic values
- If it's a script, include a clear entry point and example usage"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="code",
    label="Code",
    color="#6366F1",
    icon="code",
    schema=CodeContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="code",
)
