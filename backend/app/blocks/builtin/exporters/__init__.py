"""
Built-in Exporters
==================
Registers all built-in artifact exporters.
Actual exporter implementations are in their own modules.
"""

from app.blocks import block_registry


def register_all():
    """Register all built-in exporters.

    Importable exporters are registered lazily — the handler imports
    the heavy library only when actually called.
    """
    from app.blocks.builtin.exporters.document_docx import block as docx_block
    from app.blocks.builtin.exporters.spreadsheet_xlsx import block as xlsx_block
    from app.blocks.builtin.exporters.spreadsheet_csv import block as csv_block
    from app.blocks.builtin.exporters.universal_pdf import block as pdf_block

    block_registry.register_exporter(docx_block)
    block_registry.register_exporter(xlsx_block)
    block_registry.register_exporter(csv_block)
    block_registry.register_exporter(pdf_block)
