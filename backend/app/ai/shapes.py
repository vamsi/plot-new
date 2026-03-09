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
    "document": ShapeSpec(
        name="document",
        phase_semantics='Document sections in logical order — use a single group called "Sections"',
        task_detail_focus="substantive section content (200-500 words), supporting data, key arguments, professional prose",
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
    # Document / long-form writing (check before comparison)
    (r"\b(write\s+(a|an|my|the)|draft\s+(a|an|my|the)|business\s+plan\b|pitch\s+deck|white\s*paper|strategy\s+document|marketing\s+plan|project\s+proposal|grant\s+proposal|policy\s+document|handbook\b|playbook\b|manifesto\b|report\s+on|memo\s+on)", "document"),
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


# =============================================================================
# GENERATION DEPTH INFERENCE (plan / curate)
# =============================================================================
# "produce" is never auto-inferred — it is set on-demand via Run.

# Explicit PLAN signals: user wants a process/workflow, not items.
# Checked FIRST — most specific signal.
_PLAN_PATTERNS: list[str] = [
    # Explicit process questions
    r"\b(how\s+do\s+i|how\s+to|what'?s\s+the\s+(process|steps?)\s+for)",
    r"\b(guide\s+(me|us)\s+through|walk\s+me\s+through|steps?\s+to\s+(achieve|accomplish|complete))",
    # "help me" + process verbs (plan/build/launch/organize/manage)
    r"\b(help\s+me|help\s+us)\s+(plan|build|launch|organize|manage|coordinate|set\s+up)\b",
    # Singular + process verb → plan to create ONE thing (not items)
    # Excludes nouns that are typically curate targets (list, recipe, menu, routine, etc.)
    r"\b(write|create|build|develop|design|draft|launch|ship)\s+(a|an|my|the|our)\s+(?!list|recipe|menu|routine|workout|meal|playlist|reading)\w+\b(?!\s+\d)",
    # Production/pipeline language
    r"\b(pipeline|workflow|process|system)\s+(for|to)\b",
]

# "Curate" patterns: user wants a list of items/recommendations decided for them.
_CURATE_PATTERNS: list[str] = [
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
    r"\b(give\s+me|list\s+of|what\s+(are|should)|suggest)\b.*\b(meal|recipe|book|movie|show|place|exercise|gift|idea|name|song|podcast|restaurant|activity|game|app|tool|question|theme|topic|blog|article|email|tweet|headline|tip|hack|example)",
    # Quantity + any noun → curate (items, content nouns, ideas — all become curate titles)
    r"\b\d+\s+(?:\w+\s+){0,3}(ideas?|topics?|titles?|concepts?|suggestions?|prompts?|angles?|pitches?|talking\s+points?|subject\s+lines?|headlines?|taglines?|slogans?|blog\s*posts?|articles?|essays?|emails?|newsletters?|recipes?|posts?|tweets?|reels?|captions?|hooks?)\b",
    # Generic "N things" — tips, tricks, hacks, ways, reasons, etc.
    r"\b\d+\s+(?:\w+\s+){0,3}(idea|tip|trick|hack|way|reason|example|strateg(?:y|ies)|tactic|lesson|rule|principle|mistake|myth|fact|stat|quote|insight|takeaway|benefit|feature|use\s+case)s?\b",
    # "top N" / "best N" / "list of N" — strong content-list signals
    r"\b(list\s+of\s+\d+|top\s+\d+|best\s+\d+|\d+\s+best)\b",
]


def infer_generation_depth(intent: str, prompt: str) -> str:
    """Infer generation depth from prompt when Router is skipped.

    Returns: "plan" or "curate" (never "produce" — produce is on-demand via Run).

    Curate = user wants ITEM TITLES/RECOMMENDATIONS (ideas, book titles, blog posts).
    Plan   = user wants ACTION STEPS (a workflow to accomplish a goal).
    """
    prompt_lower = prompt.lower()

    # 1. Check explicit plan signals FIRST
    for pattern in _PLAN_PATTERNS:
        if re.search(pattern, prompt_lower):
            return "plan"

    # 2. Check curate patterns
    for pattern in _CURATE_PATTERNS:
        if re.search(pattern, prompt_lower):
            return "curate"

    # 3. Default: plan
    return "plan"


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


# =============================================================================
# CLASSIFICATION GUARDRAIL: Shape × Intent × Depth compatibility
# =============================================================================

# Shapes that ALWAYS force plan depth (can never be curate/produce).
_SHAPE_DEPTH_FORCE: dict[str, str] = {
    "document": "plan",     # Documents are structured writing, not item lists
    "comparison": "plan",   # Comparisons are analysis workflows
    "tracker": "plan",      # Trackers manage items through status stages
}

# (intent, content_mode) → preferred shapes in priority order.
# If the current shape isn't in this list, it gets corrected to the first entry.
_PREFERRED_SHAPES: dict[tuple[str, bool], list[str]] = {
    # Content mode (tasks = items) — applies to both curate and produce
    ("create", True):    ["checklist", "calendar"],
    ("learn", True):     ["checklist", "curriculum"],
    ("research", True):  ["checklist"],
    ("campaign", True):  ["calendar", "checklist"],
    ("personal", True):  ["checklist", "routine"],
    ("event", True):     ["checklist", "schedule"],
    ("travel", True):    ["itinerary", "checklist"],
    ("ops", True):       ["checklist", "routine"],

    # Action mode (tasks = steps)
    ("create", False):   ["project", "calendar", "document"],
    ("build", False):    ["project", "checklist"],
    ("launch", False):   ["project", "checklist"],
    ("campaign", False): ["calendar", "project"],
    ("pipeline", False): ["project", "tracker"],
    ("roadmap", False):  ["project"],
    ("ops", False):      ["routine", "project", "checklist", "tracker"],
    ("event", False):    ["schedule", "project", "budget"],
    ("learn", False):    ["curriculum", "project"],
    ("research", False): ["comparison", "project"],
    ("travel", False):   ["itinerary", "schedule"],
    ("personal", False): ["routine", "project", "checklist", "tracker"],
}


def validate_classification_depth(
    intent: str,
    output_shape: str,
    generation_depth: str,
) -> tuple[str, str]:
    """Correct contradictory shape × intent × generation_depth combinations.

    Returns (corrected_shape, corrected_depth).
    """
    # 1. Shape-forced depth overrides
    if output_shape in _SHAPE_DEPTH_FORCE:
        generation_depth = _SHAPE_DEPTH_FORCE[output_shape]

    # 2. Check if current shape is compatible with (intent, content_mode)
    content_mode = generation_depth in ("curate", "produce")
    key = (intent, content_mode)
    allowed = _PREFERRED_SHAPES.get(key)
    if allowed and output_shape not in allowed:
        output_shape = allowed[0]

    return output_shape, generation_depth


# =============================================================================
# UTILITY: derive depth from plot settings (backward compat)
# =============================================================================

def derive_depth_from_settings(plot_classification: dict) -> tuple[str, bool]:
    """Extract generation_depth and content_mode from plot settings.

    Handles backward compat: old plots only have content_mode (bool),
    new plots have generation_depth (str).

    Returns (generation_depth, content_mode).
    """
    generation_depth = plot_classification.get(
        "generation_depth",
        "curate" if plot_classification.get("content_mode", False) else "plan",
    )
    content_mode = generation_depth in ("curate", "produce")
    return generation_depth, content_mode
