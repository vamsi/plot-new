"""
Agent Memory Service
====================
Capture, store, and inject AI preferences learned from user edits.

Three operations:
1. Capture — Diff user edits against AI output to extract preference signals
2. Store — Write signals to agent_memories table with confidence scoring
3. Inject — Query memories and serialize into context block for system prompts
"""

import logging
from uuid import UUID

from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent_memory import AgentMemory

logger = logging.getLogger("app.services.agent_memory")

# Category constants
CAT_TONE = "tone"
CAT_STRUCTURE = "structure"
CAT_DOMAIN = "domain"
CAT_STYLE = "style"
CAT_REJECTION = "rejection"
CAT_PREFERENCE = "preference"

# Confidence thresholds
MIN_CONFIDENCE_TO_INJECT = 0.3
CONFIDENCE_INCREMENT = 0.15
CONFIDENCE_DECREMENT = 0.05
MAX_CONFIDENCE = 1.0
MAX_MEMORIES_PER_QUERY = 20


# =============================================================================
# CAPTURE — Extract preference signals from user edits
# =============================================================================

def extract_edit_signals(
    original: dict,
    edited: dict,
    context: str = "",
) -> list[dict]:
    """Compare AI-generated output with user edits to extract preference signals.

    Returns a list of signal dicts: {category, key, value}
    """
    signals = []

    # Task title changes → style preference
    if "title" in original and "title" in edited:
        orig_title = original["title"]
        new_title = edited["title"]
        if orig_title != new_title and new_title:
            signals.append({
                "category": CAT_STYLE,
                "key": "title_edit",
                "value": {
                    "original": orig_title,
                    "edited": new_title,
                    "context": context,
                },
            })

    # Description changes → tone/detail preference
    if "description" in original and "description" in edited:
        orig_desc = original.get("description") or ""
        new_desc = edited.get("description") or ""
        if orig_desc != new_desc and new_desc:
            # Detect if user prefers more or less detail
            len_ratio = len(new_desc) / max(len(orig_desc), 1)
            signals.append({
                "category": CAT_TONE,
                "key": "description_detail_preference",
                "value": {
                    "direction": "more_detail" if len_ratio > 1.3 else "less_detail" if len_ratio < 0.7 else "similar",
                    "len_ratio": round(len_ratio, 2),
                    "context": context,
                },
            })

    # Priority changes → priority preference
    if "priority" in original and "priority" in edited:
        orig_pri = original.get("priority")
        new_pri = edited.get("priority")
        if orig_pri != new_pri and new_pri:
            signals.append({
                "category": CAT_PREFERENCE,
                "key": "priority_correction",
                "value": {
                    "from": orig_pri,
                    "to": new_pri,
                    "context": context,
                },
            })

    # Status changes → status preference
    if "status" in original and "status" in edited:
        orig_status = original.get("status")
        new_status = edited.get("status")
        if orig_status != new_status and new_status:
            signals.append({
                "category": CAT_PREFERENCE,
                "key": "status_correction",
                "value": {
                    "from": orig_status,
                    "to": new_status,
                    "context": context,
                },
            })

    # Task removal → rejection signal
    if original.get("_removed"):
        signals.append({
            "category": CAT_REJECTION,
            "key": "task_removed",
            "value": {
                "title": original.get("title", ""),
                "phase": original.get("phase_slug", ""),
                "context": context,
            },
        })

    return signals


# =============================================================================
# STORE — Persist signals with confidence scoring
# =============================================================================

async def store_signals(
    db: AsyncSession,
    user_id: UUID,
    signals: list[dict],
    plot_id: UUID | None = None,
) -> int:
    """Store preference signals to the agent_memories table.

    Uses upsert logic: if a matching (user_id, plot_id, category, key) exists,
    boost its confidence. Otherwise create a new memory.

    Returns the number of memories created/updated.
    """
    count = 0

    for signal in signals:
        category = signal["category"]
        key = signal["key"]
        value = signal["value"]

        # Check for existing memory with same category+key
        query = select(AgentMemory).where(
            and_(
                AgentMemory.user_id == user_id,
                AgentMemory.category == category,
                AgentMemory.key == key,
            )
        )
        if plot_id:
            query = query.where(AgentMemory.plot_id == plot_id)
        else:
            query = query.where(AgentMemory.plot_id.is_(None))

        result = await db.execute(query)
        existing = result.scalar_one_or_none()

        if existing:
            # Boost confidence on repeated signals
            existing.confidence = min(
                existing.confidence + CONFIDENCE_INCREMENT,
                MAX_CONFIDENCE,
            )
            # Merge value (keep latest)
            if isinstance(existing.value, dict) and isinstance(value, dict):
                existing.value = {**existing.value, **value}
            else:
                existing.value = value
        else:
            memory = AgentMemory(
                user_id=user_id,
                plot_id=plot_id,
                category=category,
                key=key,
                value=value,
                confidence=0.5,
            )
            db.add(memory)

        count += 1

    if count > 0:
        await db.flush()

    return count


# =============================================================================
# INJECT — Query memories and build context block for prompts
# =============================================================================

async def get_memory_context(
    db: AsyncSession,
    user_id: UUID,
    plot_id: UUID | None = None,
) -> str:
    """Query agent memories and serialize into a context block for system prompts.

    Returns a formatted string (~200-500 tokens) that can be appended to prompts.
    Returns empty string if no memories found (graceful degradation).
    """
    # Fetch user-level + plot-level memories above confidence threshold
    conditions = [
        AgentMemory.user_id == user_id,
        AgentMemory.confidence >= MIN_CONFIDENCE_TO_INJECT,
    ]

    if plot_id:
        # Get both user-wide (plot_id IS NULL) and plot-specific memories
        from sqlalchemy import or_
        conditions.append(
            or_(AgentMemory.plot_id.is_(None), AgentMemory.plot_id == plot_id)
        )
    else:
        conditions.append(AgentMemory.plot_id.is_(None))

    query = (
        select(AgentMemory)
        .where(and_(*conditions))
        .order_by(AgentMemory.confidence.desc())
        .limit(MAX_MEMORIES_PER_QUERY)
    )

    result = await db.execute(query)
    memories = result.scalars().all()

    if not memories:
        return ""

    # Group by category
    by_category: dict[str, list[AgentMemory]] = {}
    for mem in memories:
        by_category.setdefault(mem.category, []).append(mem)

    # Build context block
    lines = [
        "",
        "═══════════════════════════════════════",
        "USER PREFERENCES (learned from previous interactions)",
        "═══════════════════════════════════════",
        "",
    ]

    for category, mems in by_category.items():
        lines.append(f"**{category.upper()}:**")
        for mem in mems:
            value = mem.value
            if isinstance(value, dict):
                # Format key-value pairs concisely
                parts = []
                for k, v in value.items():
                    if k != "context":  # Skip internal context field
                        parts.append(f"{k}={v}")
                value_str = ", ".join(parts)
            else:
                value_str = str(value)
            conf_label = "strong" if mem.confidence >= 0.7 else "moderate"
            lines.append(f"- {mem.key}: {value_str} ({conf_label} signal)")
        lines.append("")

    lines.append("Apply these preferences where relevant. If they conflict with explicit instructions, the explicit instructions win.")
    lines.append("")

    return "\n".join(lines)


async def capture_task_edit(
    db: AsyncSession,
    user_id: UUID,
    plot_id: UUID,
    original_data: dict,
    updated_data: dict,
    context: str = "",
) -> int:
    """Convenience: extract signals from a task edit and store them.

    Called from task PATCH endpoints when AI-generated tasks are edited.
    Returns number of memories stored.
    """
    if not original_data.get("ai_generated"):
        return 0

    signals = extract_edit_signals(original_data, updated_data, context=context)
    if not signals:
        return 0

    return await store_signals(db, user_id, signals, plot_id=plot_id)
