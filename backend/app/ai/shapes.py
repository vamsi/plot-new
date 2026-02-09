"""
Shape Registry
==============
Defines output shapes that control how plans are structured.
Each shape adjusts phase semantics, card detail focus, and scheduling mode.
"""

from dataclasses import dataclass


@dataclass
class ShapeSpec:
    name: str               # "project", "itinerary", etc.
    phase_semantics: str    # What phases mean for this shape
    card_detail_focus: str  # What card details to emphasize
    scheduler_mode: str     # "dag" | "slot" | "pass"


SHAPES: dict[str, ShapeSpec] = {
    "project": ShapeSpec(
        name="project",
        phase_semantics="Sequential work stages (e.g. Planning, Design, Development, Testing, Launch)",
        card_detail_focus="checklists, dependencies, time estimates, acceptance criteria",
        scheduler_mode="dag",
    ),
    "schedule": ShapeSpec(
        name="schedule",
        phase_semantics="Time periods (e.g. Monday/Tuesday, Week 1/Week 2, Morning/Afternoon)",
        card_detail_focus="time slots, prep info, materials needed",
        scheduler_mode="slot",
    ),
    "itinerary": ShapeSpec(
        name="itinerary",
        phase_semantics="Days or segments of a journey (e.g. Day 1, Day 2, Travel Day)",
        card_detail_focus="travel times, addresses, booking info, estimated costs",
        scheduler_mode="slot",
    ),
    "calendar": ShapeSpec(
        name="calendar",
        phase_semantics="Time buckets for publishing or content (e.g. Week 1, Month 1, Q1)",
        card_detail_focus="content format, target audience, hashtags, platform",
        scheduler_mode="pass",
    ),
    "routine": ShapeSpec(
        name="routine",
        phase_semantics="Cycle segments (e.g. Warm-up, Main Workout, Cooldown, Rest Day)",
        card_detail_focus="sets/reps/duration, difficulty level, modifications",
        scheduler_mode="slot",
    ),
    "budget": ShapeSpec(
        name="budget",
        phase_semantics="Spending categories (e.g. Venue, Catering, Decorations, Entertainment)",
        card_detail_focus="cost ranges, benchmarks, vendor info",
        scheduler_mode="pass",
    ),
    "curriculum": ShapeSpec(
        name="curriculum",
        phase_semantics="Learning stages, progressively building (e.g. Fundamentals, Intermediate, Advanced)",
        card_detail_focus="prerequisites, resources, study time estimates",
        scheduler_mode="dag",
    ),
    "checklist": ShapeSpec(
        name="checklist",
        phase_semantics='No phases — use a single phase called "Tasks"',
        card_detail_focus="priority flag, quick time estimate, concise notes",
        scheduler_mode="pass",
    ),
}


def get_shape_spec(name: str) -> ShapeSpec:
    """Get a shape spec by name, falling back to 'project'."""
    return SHAPES.get(name, SHAPES["project"])
