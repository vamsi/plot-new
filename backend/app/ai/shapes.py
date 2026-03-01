"""
Shape Registry
==============
Defines output shapes that control how plans are structured.
Each shape adjusts phase semantics, task detail focus, and scheduling mode.
"""

from dataclasses import dataclass


@dataclass
class ShapeSpec:
    name: str               # "project", "itinerary", etc.
    phase_semantics: str    # What phases mean for this shape
    task_detail_focus: str  # What task details to emphasize
    scheduler_mode: str     # "dag" | "slot" | "pass"


SHAPES: dict[str, ShapeSpec] = {
    "project": ShapeSpec(
        name="project",
        phase_semantics="Sequential work stages (e.g. Planning, Design, Development, Testing, Launch)",
        task_detail_focus="checklists, dependencies, time estimates, acceptance criteria",
        scheduler_mode="dag",
    ),
    "schedule": ShapeSpec(
        name="schedule",
        phase_semantics="Time periods (e.g. Monday/Tuesday, Week 1/Week 2, Morning/Afternoon)",
        task_detail_focus="time slots, prep info, materials needed",
        scheduler_mode="slot",
    ),
    "itinerary": ShapeSpec(
        name="itinerary",
        phase_semantics="Days or segments of a journey (e.g. Day 1, Day 2, Travel Day)",
        task_detail_focus="travel times, addresses, booking info, estimated costs",
        scheduler_mode="slot",
    ),
    "calendar": ShapeSpec(
        name="calendar",
        phase_semantics="Time buckets for publishing or content (e.g. Week 1, Month 1, Q1)",
        task_detail_focus="content format, target audience, hashtags, platform",
        scheduler_mode="pass",
    ),
    "routine": ShapeSpec(
        name="routine",
        phase_semantics="Cycle segments (e.g. Warm-up, Main Workout, Cooldown, Rest Day)",
        task_detail_focus="sets/reps/duration, difficulty level, modifications",
        scheduler_mode="slot",
    ),
    "budget": ShapeSpec(
        name="budget",
        phase_semantics="Spending categories (e.g. Venue, Catering, Decorations, Entertainment)",
        task_detail_focus="cost ranges, benchmarks, vendor info",
        scheduler_mode="pass",
    ),
    "curriculum": ShapeSpec(
        name="curriculum",
        phase_semantics="Learning stages, progressively building (e.g. Fundamentals, Intermediate, Advanced)",
        task_detail_focus="prerequisites, resources, study time estimates",
        scheduler_mode="dag",
    ),
    "checklist": ShapeSpec(
        name="checklist",
        phase_semantics='No phases — use a single phase called "Tasks"',
        task_detail_focus="priority flag, quick time estimate, concise notes",
        scheduler_mode="pass",
    ),
    "comparison": ShapeSpec(
        name="comparison",
        phase_semantics="Options or alternatives being evaluated (e.g. Tool A, Tool B, Tool C — or criteria categories like Cost, Features, Support)",
        task_detail_focus="pros, cons, scoring against criteria, cost/pricing, fit assessment, evidence, recommendation",
        scheduler_mode="pass",
    ),
    "tracker": ShapeSpec(
        name="tracker",
        phase_semantics="Status categories or pipeline stages (e.g. Applied, Interviewing, Offer, Closed — or Active, On Hold, Completed)",
        task_detail_focus="current status, date logged, key notes, next action, contact info, priority",
        scheduler_mode="pass",
    ),
}


def get_shape_spec(name: str) -> ShapeSpec:
    """Get a shape spec by name, falling back to 'project'."""
    return SHAPES.get(name, SHAPES["project"])


# =============================================================================
# SHAPE INFERENCE (for pre-selected complexity+intent path)
# =============================================================================

import re

# Intent → default shape when no prompt keywords match
_INTENT_SHAPE_DEFAULTS: dict[str, str] = {
    "learn": "curriculum",
    "event": "schedule",
    "ops": "routine",
    "campaign": "calendar",
    "research": "comparison",
    "travel": "itinerary",
}

# Keyword patterns → shape (checked in order, first match wins).
# More-specific patterns (multi-word) come before broader single-word patterns.
_PROMPT_SHAPE_PATTERNS: list[tuple[str, str]] = [
    # Checklist (specific multi-word patterns — check before travel keywords)
    (r"\b(checklist|packing\s+list|grocery|shopping\s+list|to[\s-]?do\s+list|moving\s+checklist|cleaning\s+list)", "checklist"),
    # Comparison / evaluation (check before generic patterns)
    (r"\b(compare|vs\.?|versus|pros?\s+and\s+cons?|evaluate\s+\w|which\s+(is|are)\s+better|decide\s+between|choose\s+between|head[\s-]to[\s-]head|benchmark|side[\s-]by[\s-]side|rank\s+\w|score\s+\w|rate\s+\w|assess\s+\w)", "comparison"),
    # Tracker / registry (check before pipeline keywords)
    (r"\b(track\s+(my|our|the)|tracker|log\s+(my|our|the)|monitor\s+(my|our)|keep\s+track|manage\s+my\s+\w+\s*(list|application|contact|lead|inventory|habit|progress))", "tracker"),
    # Content calendar (multi-word patterns — check before generic "plan")
    (r"\b(content\s+(calendar|plan|strateg)|social\s+media|posting|editorial|newsletter|blog\s+(calendar|plan)|youtube\s+plan|podcast\s+plan)", "calendar"),
    # Budget / finance
    (r"\b(budget|cost\s+break|expens|spending|financ|money\s+manag|cost\s+estimat|price\s+compar)", "budget"),
    # Routine / habits
    (r"\b(routine|workout|exercise|habit|fitness|gym\s+plan|training\s+plan|daily\s+plan|morning\s+routine|evening\s+routine|meal\s+prep)", "routine"),
    # Schedule / events
    (r"\b(schedule|timetable|agenda|conference|summit|workshop|seminar|retreat|wedding|party|reunion|ceremony|meeting\s+plan)", "schedule"),
    # Travel / itinerary
    (r"\b(trip|travel|itinerar|vacation|holiday|visit\s+\w+|tour\b|journey|backpack|road\s*trip|flight|hotel|hostel|sightse)", "itinerary"),
    # Learning / curriculum
    (r"\b(learn|study|course|curriculum|tutorial|training\s+program|lesson|masterclass|bootcamp|syllabus|education)", "curriculum"),
]


# Prompt patterns that indicate content/recommendation mode (tasks = items, not actions)
_CONTENT_MODE_PATTERNS: list[str] = [
    # Meal / food planning
    r"\b(meals?\s+plan|meals?\s+for|menu|what\s+to\s+(eat|cook)|breakfast|lunch|dinner|snack|recipe|diet\s+plan|food\s+plan)",
    # Reading / watching / listening
    r"\b(book.?\s+(list|to\s+read|recommend)|reading\s+list|watch\s*list|movie.?\s+to\s+watch|show.?\s+to\s+watch|podcast.?\s+to\s+listen|playlist|album.?\s+to\s+listen|song.?\s+to\s+listen)",
    # Gift / shopping ideas
    r"\b(gift\s+idea|present\s+idea|what\s+to\s+(buy|get|gift)|shopping\s+idea)",
    # Travel activities / places
    r"\b(place.?\s+to\s+visit|thing.?\s+to\s+do\s+in|attraction|sightse|itinerar|trip\s+to|travel\s+to|vacation|restaurant.?\s+to\s+try|bar.?\s+to\s+visit|spot.?\s+to\s+visit)",
    # Exercise / workout specifics
    r"\b(exercise|workout\s+(plan|routine)|gym\s+(plan|routine)|training\s+(plan|routine))",
    # Questions / prompts / quizzes
    r"\b(interview\s+question|quiz\s+question|discussion\s+(question|prompt)|FAQ\b|trivia\s+question|icebreaker\s+(question|activit)|conversation\s+starter|survey\s+question)",
    # Names / ideas / brainstorming
    r"\b(name\s+idea|brand\s+name|startup\s+idea|date\s+idea|party\s+(idea|theme)|topic\s+idea|baby\s+name|product\s+name|brainstorm|side\s+hustle\s+idea|business\s+idea)",
    # Tools / apps / resources
    r"\b(best\s+(tool|app|software|resource|plugin|extension|platform|service)\w*\s+(for|to)|tool.?\s+for\s+\w|app.?\s+for\s+\w|must[\s-]have\s+(tool|app))",
    # Activities / games / team building
    r"\b(team\s+building\s+(activit|game|idea)|icebreaker|game.?\s+(for|to\s+play)|activit(y|ies)\s+for\s+\w|workshop\s+activit|fun\s+thing.?\s+to\s+do)",
    # Recommendations / ideas pattern
    r"\b(recommend|suggestion|idea.?\s+for|pick.?\s+for|best\s+\w+\s+for)",
    # "give me" / "list of" / "what are" patterns
    r"\b(give\s+me|list\s+of|what\s+(are|should)|suggest)\b.*\b(meal|recipe|book|movie|show|place|exercise|gift|idea|name|song|podcast|restaurant|activity|game|app|tool|question|theme|topic)",
]


def infer_content_mode(intent: str, prompt: str) -> bool:
    """Infer whether the prompt wants content/item tasks vs action tasks.

    Content mode = tasks ARE the items (meals, books, exercises, places).
    Action mode = tasks are steps to accomplish a goal.
    """
    prompt_lower = prompt.lower()

    for pattern in _CONTENT_MODE_PATTERNS:
        if re.search(pattern, prompt_lower):
            return True

    return False


def infer_output_shape(intent: str, prompt: str, complexity: str = "medium") -> str:
    """Infer the best output_shape from intent + prompt keywords.

    Used when complexity+intent are pre-selected and the Router agent is skipped.
    Checks prompt keywords first (most specific), then intent defaults,
    then falls back to "project".
    """
    prompt_lower = prompt.lower()

    # 1. Prompt keywords (most specific signal)
    for pattern, shape in _PROMPT_SHAPE_PATTERNS:
        if re.search(pattern, prompt_lower):
            return shape

    # 2. Intent defaults
    if intent in _INTENT_SHAPE_DEFAULTS:
        return _INTENT_SHAPE_DEFAULTS[intent]

    # 3. Simple + short prompt → checklist
    if complexity == "simple" and len(prompt.split()) < 12:
        return "checklist"

    return "project"
