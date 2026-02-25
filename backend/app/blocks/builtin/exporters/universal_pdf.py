"""Exporter: Any artifact → .pdf (universal)."""

import importlib.util
import io
import json
import logging

from app.blocks.registry import ExporterBlock

logger = logging.getLogger("app.blocks.exporters.pdf")


def availability_check() -> tuple[bool, str | None]:
    if importlib.util.find_spec("reportlab") is None:
        return False, "PDF export requires reportlab"
    return True, None


async def handler(content: dict, metadata: dict | None = None) -> bytes:
    """Convert any artifact content to PDF bytes.

    Uses reportlab for basic PDF generation. Falls back to plain text
    rendering of the content if the structure is unknown.
    """
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
        from reportlab.lib.styles import getSampleStyleSheet
    except ImportError:
        raise RuntimeError("reportlab is required for PDF export. Install with: pip install reportlab")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter)
    styles = getSampleStyleSheet()
    story = []

    title = (metadata or {}).get("title", "Artifact Export")
    story.append(Paragraph(title, styles["Title"]))
    story.append(Spacer(1, 12))

    # Document type
    if "sections" in content:
        for section in content["sections"]:
            heading = section.get("heading", "")
            body = section.get("content", "")
            if heading:
                story.append(Paragraph(heading, styles["Heading2"]))
            if body:
                # Basic markdown stripping for PDF
                clean = body.replace("**", "").replace("*", "").replace("#", "")
                for para in clean.split("\n\n"):
                    stripped = para.strip()
                    if stripped:
                        story.append(Paragraph(stripped, styles["BodyText"]))
                        story.append(Spacer(1, 6))

    # Checklist type
    elif "items" in content:
        for item in content["items"]:
            check = "[x]" if item.get("checked") else "[ ]"
            title_text = item.get("title", "")
            story.append(Paragraph(f"{check} {title_text}", styles["BodyText"]))

    # Email type
    elif "subject" in content and "body" in content:
        story.append(Paragraph(f"Subject: {content['subject']}", styles["Heading3"]))
        if content.get("to"):
            story.append(Paragraph(f"To: {content['to']}", styles["BodyText"]))
        story.append(Spacer(1, 12))
        body = content.get("body", "")
        for para in body.split("\n\n"):
            stripped = para.strip()
            if stripped:
                story.append(Paragraph(stripped, styles["BodyText"]))

    # Spreadsheet type
    elif "headers" in content and "rows" in content:
        from reportlab.platypus import Table, TableStyle
        from reportlab.lib import colors

        headers = content["headers"]
        rows = content["rows"]
        table_data = [headers] + rows
        table = Table(table_data)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.grey),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
            ("ALIGN", (0, 0), (-1, -1), "LEFT"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ]))
        story.append(table)

    # Fallback: JSON dump
    else:
        story.append(Paragraph(json.dumps(content, indent=2), styles["Code"]))

    doc.build(story)
    return buf.getvalue()


block = ExporterBlock(
    artifact_type="*",
    format_key="pdf",
    label="PDF Document",
    mime_type="application/pdf",
    extension=".pdf",
    handler=handler,
    availability_check=availability_check,
)
