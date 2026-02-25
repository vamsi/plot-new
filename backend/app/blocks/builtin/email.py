"""Built-in block: Email artifact type."""

from pydantic import BaseModel, Field

from app.blocks.registry import ArtifactTypeBlock


# =============================================================================
# SCHEMA (extracted from app.ai.schemas)
# =============================================================================

class EmailContent(BaseModel):
    """Structured content for email draft artifacts."""
    subject: str = Field(description="Email subject line")
    to: str = Field(default="recipient@example.com", description="Recipient email")
    body: str = Field(description="Email body in markdown")


# =============================================================================
# PREVIEW BUILDER (extracted from engine._build_preview)
# =============================================================================

def build_preview(content: dict) -> dict | None:
    return {
        "subject": content.get("subject", ""),
        "to": content.get("to", ""),
        "body_preview": (content.get("body", "") or "")[:150],
    }


# =============================================================================
# PROMPT INSTRUCTIONS (extracted from prompts.ARTIFACT_TYPE_INSTRUCTIONS)
# =============================================================================

PROMPT_INSTRUCTIONS = """TYPE: EMAIL
Return a JSON object with "subject" (string), "to" (string), and "body" (string with full markdown).

REQUIREMENTS:
- Subject line should be specific and professional: "Q2 Marketing Campaign — Kickoff Meeting Request" NOT "Meeting"
- "to" field should use a contextual placeholder like "marketing-team@company.com" or "vendor-name@example.com" — something that indicates the intended recipient
- Body should be a complete, ready-to-send professional email:
  - Proper greeting/salutation appropriate to the relationship
  - 2-4 paragraphs of substantive content
  - Clear purpose stated in the first paragraph
  - Specific details, dates, or asks in the middle
  - Clear call-to-action or next steps at the end
  - Professional sign-off
- Use markdown formatting in the body: **bold** for key points, bullet lists for items, etc.
- The email should be specific to this project — reference real details from the context"""


# =============================================================================
# BLOCK REGISTRATION
# =============================================================================

block = ArtifactTypeBlock(
    type_key="email",
    label="Email",
    color="#8B5CF6",
    icon="mail",
    schema=EmailContent,
    prompt_instructions=PROMPT_INSTRUCTIONS,
    preview_builder=build_preview,
    enum_value="email",
)
