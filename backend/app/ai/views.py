"""
AI View Generator
=================
Rule-based view generation from classification data.
Produces 3-5 context-aware views based on output_shape, scheduler_mode,
intent, and complexity. Zero LLM calls — pure deterministic computation.
"""

from app.ai.schemas import Classification
from app.ai.shapes import get_shape_spec


# =============================================================================
# VIEW CONFIG BUILDER
# =============================================================================

def _make_config(
    layout: str,
    scheduler_mode: str,
    primary_property_id: str | None = None,
    compact: bool = False,
    sort_field: str | None = None,
    sort_dir: str | None = None,
) -> dict:
    """Build a ViewConfig dict matching the frontend interface."""
    # Default sort by layout
    if sort_field is None:
        if layout in ("board", "calendar", "timeline"):
            sort_field, sort_dir = "status", "asc"
        elif layout == "list":
            sort_field, sort_dir = "priority", "desc"
        else:  # grid
            sort_field, sort_dir = "priority", "asc"
    sort_dir = sort_dir or "asc"

    has_dates = scheduler_mode in ("dag", "slot")
    show_artifacts = layout == "grid"

    group_by = f"prop:{primary_property_id}" if primary_property_id else "status"

    return {
        "searchQuery": "",
        "filters": {"status": [], "priority": []},
        "sort": {"field": sort_field, "direction": sort_dir},
        "settings": {
            "showCompleted": True,
            "compactMode": compact,
            "groupBy": group_by,
            "properties": {
                "checkbox": False,
                "priority": True,
                "due_date": has_dates,
                "artifacts": show_artifacts,
                "assignee": False,
            },
        },
    }


def _make_view(
    index: int,
    name: str,
    layout: str,
    scheduler_mode: str,
    primary_property_id: str | None = None,
    compact: bool = False,
    sort_field: str | None = None,
    sort_dir: str | None = None,
) -> dict:
    """Build a single View dict matching the frontend interface."""
    return {
        "id": f"view-ai-{index}-{layout}",
        "name": name,
        "layout": layout,
        "config": _make_config(layout, scheduler_mode, primary_property_id, compact, sort_field, sort_dir),
        "isDefault": True,
    }


# =============================================================================
# SHAPE → VIEW DEFINITIONS
# =============================================================================

# Each entry: (name, layout) or (name, layout, sort_field, sort_dir)
_ViewDef = tuple[str, str] | tuple[str, str, str, str]

_SHAPE_VIEWS: dict[str, list[_ViewDef]] = {
    "project": [
        ("Board", "board"),
        ("Timeline", "timeline"),
        ("Priority Queue", "list"),
        ("Master Grid", "grid"),
    ],
    "schedule": [
        ("Calendar", "calendar"),
        ("Schedule", "timeline"),
        ("Board", "board"),
        ("Details", "grid"),
    ],
    "itinerary": [
        ("Trip Timeline", "timeline"),
        ("Trip Calendar", "calendar"),
        ("Activities", "board"),
        ("All Details", "grid"),
    ],
    "calendar": [
        ("Content Board", "board"),
        ("Content Grid", "grid"),
        ("Overview", "list"),
    ],
    "routine": [
        ("Routine", "list"),
        ("Daily Plan", "board"),
        ("Progress", "grid"),
    ],
    "budget": [
        ("Budget Grid", "grid", "budget", "desc"),
        ("Categories", "board"),
        ("Expense List", "list", "budget", "desc"),
    ],
    "curriculum": [
        ("Learning Path", "board"),
        ("Study Timeline", "timeline"),
        ("Topic Grid", "grid"),
        ("Study Plan", "list"),
    ],
    "checklist": [
        ("Checklist", "list"),
        ("Board", "board"),
        ("Details", "grid"),
    ],
    "comparison": [
        ("Comparison Grid", "grid"),
        ("Options Board", "board"),
        ("Evaluation List", "list"),
    ],
    "tracker": [
        ("Tracker Board", "board"),
        ("Status List", "list"),
        ("Full Details", "grid"),
    ],
    "document": [
        ("Document Outline", "list"),
        ("All Sections", "grid"),
    ],
}

# Intent-specific name overrides: (shape, intent) → {view_index: new_name}
# Makes view names feel contextual rather than generic.
_NAME_OVERRIDES: dict[tuple[str, str], dict[int, str]] = {
    ("project", "build"):     {0: "Dev Board", 2: "Priority Queue", 3: "All Tasks"},
    ("project", "launch"):    {0: "Launch Board", 1: "Launch Timeline", 2: "Priority Queue"},
    ("project", "roadmap"):   {0: "Roadmap Board", 1: "Roadmap Timeline"},
    ("project", "pipeline"):  {0: "Pipeline Board", 1: "Pipeline Timeline"},
    ("schedule", "event"):    {0: "Event Calendar", 1: "Event Timeline", 2: "Tasks"},
    ("curriculum", "learn"):  {0: "Learning Path", 2: "Topics", 3: "Study Plan"},
    ("routine", "personal"):  {0: "My Routine", 1: "Overview"},
    ("routine", "ops"):       {0: "Operations", 1: "Ops Board", 2: "Metrics"},
    ("calendar", "campaign"): {0: "Campaign Board", 1: "Content Grid", 2: "Overview"},
    ("itinerary", "personal"):{0: "My Trip", 1: "Trip Calendar", 2: "Activities"},
    ("itinerary", "travel"):  {0: "Trip Timeline", 1: "Trip Calendar", 2: "Activities"},
    ("comparison", "research"):{0: "Evaluation Matrix", 1: "Options", 2: "Scoring"},
}


# =============================================================================
# PUBLIC API
# =============================================================================

def generate_views(
    classification: Classification,
    primary_property_id: str | None = None,
) -> list[dict]:
    """Generate context-aware views based on classification data.

    Uses output_shape as the primary signal, with intent and complexity
    as secondary signals for view naming and display settings.

    Returns a list of View dicts with camelCase keys matching the frontend
    View interface. First view in the list is the default shown on plan load.
    """
    shape = classification.output_shape
    intent = classification.intent
    spec = get_shape_spec(shape)
    scheduler_mode = spec.scheduler_mode

    # Enable compact mode for large plans (30+ tasks)
    compact = classification.task_target >= 30

    view_defs = _SHAPE_VIEWS.get(shape, _SHAPE_VIEWS["project"])

    # Apply intent-specific name overrides
    name_overrides = _NAME_OVERRIDES.get((shape, intent), {})

    views = []
    for i, entry in enumerate(view_defs):
        if len(entry) == 4:
            name, layout, sort_field, sort_dir = entry
        else:
            name, layout = entry
            sort_field, sort_dir = None, None

        # Override name if intent-specific mapping exists
        name = name_overrides.get(i, name)

        views.append(_make_view(
            i, name, layout, scheduler_mode,
            primary_property_id=primary_property_id,
            compact=compact,
            sort_field=sort_field,
            sort_dir=sort_dir,
        ))

    return views
