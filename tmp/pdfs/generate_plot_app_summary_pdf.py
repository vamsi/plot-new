from __future__ import annotations

import re
import textwrap
from pathlib import Path

PAGE_WIDTH = 612
PAGE_HEIGHT = 792
MARGIN = 54
LEFT = MARGIN
RIGHT = PAGE_WIDTH - MARGIN


def pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def add_text(commands: list[str], x: int, y: float, text: str, font: str, size: float) -> None:
    commands.append(
        f"BT 0 0 0 rg /{font} {size:.1f} Tf 1 0 0 1 {x} {y:.1f} Tm ({pdf_escape(text)}) Tj ET"
    )


def wrap_plain(text: str, width: int) -> list[str]:
    return textwrap.wrap(text, width=width, break_long_words=False, break_on_hyphens=False)


def wrap_bullet(text: str, width: int) -> list[str]:
    wrapped = textwrap.wrap(text, width=width, break_long_words=False, break_on_hyphens=False)
    if not wrapped:
        return ["- "]
    out = [f"- {wrapped[0]}"]
    out.extend([f"  {line}" for line in wrapped[1:]])
    return out


def build_content() -> tuple[list[str], float]:
    commands: list[str] = []
    y = 754.0
    commands.append("q 1 1 1 rg 0 0 612 792 re f Q")

    def heading(text: str) -> None:
        nonlocal y
        add_text(commands, LEFT, y, text, font="F2", size=12)
        y -= 15

    def body(text: str) -> None:
        nonlocal y
        for line in wrap_plain(text, width=96):
            add_text(commands, LEFT, y, line, font="F1", size=10)
            y -= 12

    def bullets(items: list[str]) -> None:
        nonlocal y
        for item in items:
            for line in wrap_bullet(item, width=92):
                add_text(commands, LEFT + 4, y, line, font="F1", size=9.8)
                y -= 11.5

    add_text(commands, LEFT, y, "Plot App Summary", font="F2", size=18)
    y -= 24

    heading("What it is")
    body("Plot is an AI-powered planning app that turns a natural-language goal into a structured plan with phases, tasks, dependencies, and timelines.")
    body("This repo implements a React + TypeScript web app and a FastAPI backend that stream AI generation events and persist plans in PostgreSQL.")
    y -= 6

    heading("Who it is for")
    body("Primary user/persona: Not found in repo.")
    body("Repo messaging targets broad planners, including founders, product managers, developers, marketers, students, and individuals planning personal goals.")
    y -= 6

    heading("What it does")
    bullets([
        "Generates a full plot from a prompt with real-time SSE progress events.",
        "Manages work in board, list, calendar, timeline, and grid views.",
        "Supports custom task properties such as text, number, date, select, person, checkbox, and URL.",
        "Provides AI chat at both plot level and thread/task level for refinement.",
        "Generates task artifacts (document, spreadsheet, checklist, email, visual, and code).",
        "Supports collaborator roles plus public share links and public plot pages.",
    ])
    y -= 6

    heading("How it works")
    bullets([
        "Frontend: React 19 + Vite routes/pages, Zustand stores, and a central ApiClient with auth token refresh.",
        "Backend: FastAPI app mounts /api routers for auth, plots, phases, tasks, threads, artifacts, collaborators, public, usage, integrations, and AI.",
        "Generation flow: POST /api/ai/generate returns text/event-stream, creates a stub plot, and starts a background generation task.",
        "AI services orchestrate classification, planning, enrichment, scheduling, and validation steps, then write Plot/Phase/Task records via async SQLAlchemy.",
        "Data layer: PostgreSQL (with Alembic auto-migration on startup) and Redis service in docker-compose.",
    ])
    y -= 6

    heading("How to run (minimal)")
    bullets([
        "cp backend/.env.example backend/.env and set at least one LLM API key.",
        "From repo root, run: docker compose up",
        "Open http://localhost:5173 for the web app; backend is on http://localhost:8000 (docs at /docs in debug).",
    ])
    y -= 4

    add_text(commands, LEFT, y, "Evidence source files: README.md, backend/main.py, backend/app/ai/endpoints.py, backend/app/bgtasks/generation.py,", font="F1", size=8.6)
    y -= 10
    add_text(commands, LEFT, y, "backend/app/endpoints/__init__.py, web/src/App.tsx, web/src/lib/api.ts, docker-compose.yml", font="F1", size=8.6)

    return commands, y


def write_pdf(output_path: Path) -> tuple[int, float]:
    commands, final_y = build_content()

    if final_y < MARGIN:
        raise RuntimeError(f"Content overflowed single page; final y={final_y:.1f}")

    content_stream = "\n".join(commands).encode("latin-1", errors="replace")

    objects: list[bytes] = []
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>")
    objects.append(
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>"
    )
    objects.append(b"<< /Length " + str(len(content_stream)).encode("ascii") + b" >>\nstream\n" + content_stream + b"\nendstream")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")

    pdf = bytearray()
    pdf.extend(b"%PDF-1.4\n")

    offsets = [0]
    for i, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{i} 0 obj\n".encode("ascii"))
        pdf.extend(obj)
        pdf.extend(b"\nendobj\n")

    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(objects)+1}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    pdf.extend(
        (
            f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("ascii")
    )

    output_path.write_bytes(pdf)
    page_count = len(re.findall(rb"/Type /Page\b", bytes(pdf)))
    return page_count, final_y


if __name__ == "__main__":
    out = Path("output/pdf/plot-app-summary.pdf")
    out.parent.mkdir(parents=True, exist_ok=True)
    pages, y = write_pdf(out)
    print(f"Wrote: {out}")
    print(f"Page markers: {pages}")
    print(f"Final y-position: {y:.1f}")
