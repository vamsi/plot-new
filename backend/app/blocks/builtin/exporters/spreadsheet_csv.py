"""Exporter: Spreadsheet → .csv."""

import csv
import io

from app.blocks.registry import ExporterBlock


async def handler(content: dict, metadata: dict | None = None) -> bytes:
    """Convert spreadsheet artifact to CSV bytes."""
    headers = content.get("headers", [])
    rows = content.get("rows", [])

    buf = io.StringIO()
    writer = csv.writer(buf)
    if headers:
        writer.writerow(headers)
    for row in rows:
        writer.writerow(row)

    return buf.getvalue().encode("utf-8")


block = ExporterBlock(
    artifact_type="spreadsheet",
    format_key="csv",
    label="CSV File",
    mime_type="text/csv",
    extension=".csv",
    handler=handler,
)
