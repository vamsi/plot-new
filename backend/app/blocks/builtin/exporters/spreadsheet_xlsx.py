"""Exporter: Spreadsheet → .xlsx (Excel)."""

import importlib.util
import io
import logging
import re

from app.blocks.registry import ExporterBlock

logger = logging.getLogger("app.blocks.exporters.xlsx")

_INVALID_SHEET_CHARS = re.compile(r"[\[\]\*\?/\\:]")


def availability_check() -> tuple[bool, str | None]:
    if importlib.util.find_spec("openpyxl") is None:
        return False, "XLSX export requires openpyxl"
    return True, None


def _safe_sheet_title(title: str | None) -> str:
    """Sanitize worksheet title to satisfy Excel constraints."""
    base = (title or "Sheet1").strip()
    if not base:
        base = "Sheet1"
    base = _INVALID_SHEET_CHARS.sub("_", base)
    # Excel sheet names are max 31 chars.
    return base[:31] or "Sheet1"


async def handler(content: dict, metadata: dict | None = None) -> bytes:
    """Convert spreadsheet artifact to .xlsx bytes."""
    try:
        from openpyxl import Workbook
    except ImportError:
        raise RuntimeError("openpyxl is required for XLSX export. Install with: pip install openpyxl")

    wb = Workbook()
    ws = wb.active
    ws.title = _safe_sheet_title(metadata.get("title") if metadata else None)

    headers = content.get("headers", [])
    rows = content.get("rows", [])

    if headers:
        ws.append(headers)
    for row in rows:
        ws.append(row)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


block = ExporterBlock(
    artifact_type="spreadsheet",
    format_key="xlsx",
    label="Excel Spreadsheet",
    mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension=".xlsx",
    handler=handler,
    availability_check=availability_check,
)
