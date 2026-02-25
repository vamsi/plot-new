"""Exporter: Document → .docx (Word)."""

import importlib.util
import io
import logging

from app.blocks.registry import ExporterBlock

logger = logging.getLogger("app.blocks.exporters.docx")


def availability_check() -> tuple[bool, str | None]:
    if importlib.util.find_spec("docx") is None:
        return False, "DOCX export requires python-docx"
    return True, None


async def handler(content: dict, metadata: dict | None = None) -> bytes:
    """Convert document artifact to .docx bytes."""
    try:
        from docx import Document
    except ImportError:
        raise RuntimeError("python-docx is required for DOCX export. Install with: pip install python-docx")

    doc = Document()
    sections = content.get("sections", [])

    for section in sections:
        heading = section.get("heading", "")
        body = section.get("content", "")
        if heading:
            doc.add_heading(heading, level=2)
        if body:
            # Split by double newlines for paragraphs
            for para_text in body.split("\n\n"):
                stripped = para_text.strip()
                if stripped:
                    doc.add_paragraph(stripped)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


block = ExporterBlock(
    artifact_type="document",
    format_key="docx",
    label="Word Document",
    mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension=".docx",
    handler=handler,
    availability_check=availability_check,
)
