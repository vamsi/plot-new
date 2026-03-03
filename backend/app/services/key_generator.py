"""Plot key and task sequence number generation."""
import random
import string
import re
from uuid import UUID

from sqlalchemy import select, update, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.plot import Plot

# Stop words to skip when deriving initials
_STOP_WORDS = frozenset({
    "a", "an", "the", "of", "for", "and", "in", "to", "at", "on",
    "by", "is", "it", "my", "or", "so", "up", "do", "no", "we",
})

_KEY_RE = re.compile(r"^[A-Z][A-Z0-9]{1,4}$")


def _derive_candidate(name: str) -> str:
    """Derive a 2-char key candidate from a plot name."""
    words = re.findall(r"[A-Za-z]+", name)
    significant = [w for w in words if w.lower() not in _STOP_WORDS]
    if not significant:
        significant = words  # fallback: use all words including stop words

    if len(significant) >= 2:
        # Take first letter of first two significant words
        return (significant[0][0] + significant[1][0]).upper()
    elif significant:
        # Single word: take first 2 chars
        word = significant[0].upper()
        return word[:2] if len(word) >= 2 else word + "A"
    else:
        # No alphabetic chars at all
        return "PL"


def _expand_candidate(base: str, name: str, attempt: int) -> str:
    """Expand a key candidate on collision, progressively longer."""
    words = re.findall(r"[A-Za-z]+", name)
    significant = [w for w in words if w.lower() not in _STOP_WORDS]
    if not significant:
        significant = words

    if attempt == 1:
        # Try adding next letter from the longest word
        longest = max(significant, key=len) if significant else ""
        if len(longest) > 1:
            # Find a char we haven't used yet
            for ch in longest[1:]:
                expanded = (base + ch).upper()
                if _KEY_RE.match(expanded):
                    return expanded
        # Fallback: random alphanumeric
        return (base + random.choice(string.ascii_uppercase)).upper()

    # attempt >= 2: append random alphanumeric chars
    suffix_len = min(attempt, 5 - len(base))
    if suffix_len <= 0:
        # Base already at max length, randomize last chars
        suffix_len = 1
        base = base[:4]
    suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=suffix_len))
    return (base + suffix).upper()[:5]


def _validate_candidate(candidate: str) -> str:
    """Ensure candidate matches _KEY_RE, fixing or falling back if not."""
    if _KEY_RE.match(candidate):
        return candidate
    cleaned = candidate[:5].upper()
    if _KEY_RE.match(cleaned):
        return cleaned
    return "PL" + random.choice(string.ascii_uppercase)


async def generate_plot_key(db: AsyncSession, name: str) -> str:
    """Generate a unique short plot key from a name.

    Strategy: derive initials, check availability, retry with progressively
    longer/randomized keys on collision. Max 5 retries + 10 random fallbacks.

    Note: The unique constraint on Plot.key provides the ultimate guarantee.
    Callers that create a Plot with the returned key should handle
    IntegrityError on the key column and retry if needed (e.g., under
    extreme concurrency).
    """
    candidate = _validate_candidate(_derive_candidate(name))

    for attempt in range(5):
        if attempt > 0:
            candidate = _validate_candidate(
                _expand_candidate(_derive_candidate(name), name, attempt)
            )

        # Check if key exists (cheaper than catching IntegrityError every time)
        existing = await db.execute(
            select(Plot.id).where(Plot.key == candidate)
        )
        if existing.scalar_one_or_none() is not None:
            continue

        return candidate

    # Final fallback: random 4-char key
    for _ in range(10):
        candidate = random.choice(string.ascii_uppercase) + "".join(
            random.choices(string.ascii_uppercase + string.digits, k=3)
        )
        existing = await db.execute(
            select(Plot.id).where(Plot.key == candidate)
        )
        if existing.scalar_one_or_none() is None:
            return candidate

    raise RuntimeError("Could not generate a unique plot key after many attempts")


async def next_task_sequence(db: AsyncSession, plot_id: UUID, count: int = 1) -> list[int]:
    """Atomically allocate the next `count` sequence numbers for tasks in a plot.

    Uses SELECT FOR UPDATE to prevent concurrent allocation conflicts.
    Returns list of assigned numbers [old+1, old+2, ..., old+count].
    """
    result = await db.execute(
        text("SELECT task_counter FROM plots WHERE id = :pid FOR UPDATE"),
        {"pid": str(plot_id)},
    )
    current = result.scalar_one()

    new_counter = current + count
    await db.execute(
        update(Plot).where(Plot.id == plot_id).values(task_counter=new_counter)
    )

    return list(range(current + 1, new_counter + 1))
