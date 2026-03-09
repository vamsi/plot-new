"""
AI Schemas
==========
Internal Pydantic models for LLM structured output.
These are NOT API schemas — they map LLM output → your existing DB models.
"""

from typing import Annotated, Literal
from pydantic import BaseModel, Field, BeforeValidator, model_validator


# =============================================================================
# ROUTER OUTPUT
# =============================================================================

class Classification(BaseModel):
    """Agent 0 output: classify the prompt."""

    intent: str = Field(
        description="One of: build, launch, campaign, pipeline, roadmap, ops, event, create, learn, research, travel, personal"
    )
    complexity: str = Field(
        description="One of: simple, medium, complex, massive"
    )
    certainty: str = Field(
        description="One of: high, medium, low"
    )
    time_horizon_days: int = Field(
        description="Expected total duration in calendar days"
    )
    is_work: bool = Field(
        description="True for professional projects, False for personal"
    )
    task_target: int = Field(
        description="Target number of tasks to generate"
    )
    group_target: int = Field(
        description="Target number of phase groups"
    )
    title: str = Field(
        description="Generated plot title, specific and clear"
    )
    summary: str = Field(
        description="1-2 sentence plot summary"
    )
    assumptions: list[str] = Field(
        default_factory=list,
        description="Assumptions made when certainty is not high (max 5)"
    )
    output_shape: str = Field(
        default="project",
        description="One of: project, schedule, itinerary, calendar, routine, budget, curriculum, checklist, comparison, tracker, document"
    )
    icon: str = Field(
        default="",
        description="Single emoji that represents this plot (e.g. 🚀, 💒, 📱, 🎓)"
    )
    generation_depth: Literal["plan", "curate", "produce"] = Field(
        default="plan",
        description=(
            "One of: plan, curate, produce. "
            "'plan' = tasks are action steps to accomplish a goal. "
            "'curate' = tasks ARE the items/recommendations (titles only). "
            "'produce' = curate + auto-generate artifact per task (on-demand via Run only)."
        ),
    )
    content_mode: bool = Field(
        default=False,
        description="Derived from generation_depth. True when depth is 'curate' or 'produce'.",
    )

    @model_validator(mode="before")
    @classmethod
    def _coerce_depth(cls, data):
        """Coerce invalid generation_depth values from LLM output."""
        if isinstance(data, dict):
            raw = data.get("generation_depth", "plan")
            if raw not in ("plan", "curate", "produce"):
                # LLM hallucinated an invalid value — map to closest match
                data["generation_depth"] = "curate" if data.get("content_mode") else "plan"
        return data

    @model_validator(mode="after")
    def _sync_content_mode(self):
        """Keep content_mode in sync with generation_depth.
        Also clamp 'produce' → 'curate' since produce is on-demand only."""
        if self.generation_depth == "produce":
            self.generation_depth = "curate"
        self.content_mode = self.generation_depth in ("curate", "produce")
        return self


# =============================================================================
# ARCHITECT OUTPUT
# =============================================================================

class GroupingOptionDef(BaseModel):
    """A single option within a grouping property."""
    label: str = Field(description="Human-readable label like 'Venue & Logistics'")
    color: str = Field(description="Hex color like '#3B82F6'")
    description: str = Field(description="1-sentence option description")


class GroupingPropertyDef(BaseModel):
    """A grouping property definition with its options."""
    property_name: str = Field(description="Human-readable name like 'Category' or 'Workstream'")
    property_slug: str = Field(description="URL-safe slug like 'category' or 'workstream'")
    description: str = Field(default="", description="Brief description of this grouping dimension")
    options: list[GroupingOptionDef] = Field(description="The grouping options")


class TaskSkeleton(BaseModel):
    """A task skeleton — title + grouping value + order only."""
    title: str = Field(description="Specific task title, 4-10 words")
    grouping_value: str = Field(description="Slug of the grouping option this task belongs to")
    order: int = Field(description="Sort position within the plot (1-based)")


class ArchitectOutput(BaseModel):
    """Agent 1 output: plot structure."""
    grouping: GroupingPropertyDef
    tasks: list[TaskSkeleton]
    custom_properties: list["CustomPropertyDef"] = Field(
        default_factory=list,
        description="2-5 contextually relevant custom properties for the plot"
    )


class CustomPropertyDef(BaseModel):
    """A custom property definition the AI wants to create for the plot."""
    name: str = Field(description="Human-readable name like 'Budget' or 'Sprint'")
    slug: str = Field(description="URL-safe slug like 'budget' or 'sprint'")
    property_type: str = Field(description="One of: text, number, select, date, checkbox, url")
    options: list[str] = Field(
        default_factory=list,
        description="For select type only: option labels e.g. ['Small', 'Medium', 'Large']"
    )


class TaskPropertyValue(BaseModel):
    """A value for a custom property on a task."""
    slug: str = Field(description="Property slug referencing a CustomPropertyDef")
    value: str | float | bool = Field(description="The value (type depends on property_type)")


class OrganizationProposal(BaseModel):
    """Primary grouping property + alternative dimensions."""
    primary: GroupingPropertyDef = Field(description="The recommended primary grouping property")
    alternatives: list[GroupingPropertyDef] = Field(
        default_factory=list,
        description="2-3 alternative grouping dimensions the user could choose instead"
    )


class OrganizationProposalOutput(BaseModel):
    """Lightweight output: just organization proposal, no tasks."""
    organization: OrganizationProposal
    custom_properties: list[CustomPropertyDef] = Field(
        default_factory=list,
        description="2-5 contextually relevant custom properties for the plot"
    )


class TaskSkeletonOutput(BaseModel):
    """Tasks-only output for a single phase. Used in parallel per-phase generation."""
    tasks: list[TaskSkeleton]


# =============================================================================
# ENRICHER OUTPUT
# =============================================================================

def _coerce_checklist_item(value):
    """Convert string to ChecklistItem dict if needed."""
    if isinstance(value, str):
        return {"title": value, "checked": False}
    return value


class ChecklistItem(BaseModel):
    """A checklist item with title and checked status."""
    title: str = Field(description="The checklist item text")
    checked: bool = Field(default=False, description="Whether the item is checked")


# Type alias for checklist that accepts strings or dicts
ChecklistItemInput = Annotated[ChecklistItem, BeforeValidator(_coerce_checklist_item)]


# ---- Coercion maps for common LLM hallucinations ----

_STATUS_COERCE: dict[str, str] = {
    "pending": "todo", "not_started": "todo", "not started": "todo",
    "open": "todo", "backlog": "todo", "new": "todo", "planned": "todo",
    "active": "in_progress", "in-progress": "in_progress", "in progress": "in_progress",
    "started": "in_progress", "wip": "in_progress", "working": "in_progress",
    "reviewing": "review", "in_review": "review", "in review": "review",
    "complete": "done", "completed": "done", "finished": "done", "closed": "done",
    "canceled": "cancelled", "dropped": "cancelled", "removed": "cancelled",
}
_VALID_STATUSES = {"todo", "in_progress", "review", "done", "cancelled"}

_PRIORITY_COERCE: dict[str, str] = {
    "critical": "urgent", "blocker": "urgent", "highest": "urgent", "p0": "urgent",
    "important": "high", "p1": "high",
    "normal": "medium", "default": "medium", "moderate": "medium", "p2": "medium",
    "minor": "low", "nice_to_have": "low", "nice to have": "low",
    "trivial": "low", "lowest": "low", "p3": "low",
}
_VALID_PRIORITIES = {"urgent", "high", "medium", "low"}

_ARTIFACT_TYPE_COERCE: dict[str, str] = {
    "sheet": "spreadsheet", "excel": "spreadsheet", "table": "spreadsheet", "csv": "spreadsheet",
    "doc": "document", "text": "document", "report": "document", "brief": "document",
    "list": "checklist", "todo": "checklist", "tasks": "checklist",
    "mail": "email", "message": "email", "letter": "email",
    "image": "visual", "design": "visual", "diagram": "visual", "chart": "visual",
    "script": "code", "program": "code", "snippet": "code",
}
_VALID_ARTIFACT_TYPES = {"spreadsheet", "document", "checklist", "email", "visual", "code"}


def _coerce_status(v: object) -> str:
    if not isinstance(v, str):
        return "todo"
    s = v.strip().lower().replace("-", "_")
    if s in _VALID_STATUSES:
        return s
    return _STATUS_COERCE.get(s, "todo")


def _coerce_priority(v: object) -> str | None:
    if not isinstance(v, str) or not v.strip():
        return None
    s = v.strip().lower().replace("-", "_")
    if s in _VALID_PRIORITIES:
        return s
    return _PRIORITY_COERCE.get(s, None)


def _coerce_estimate_hours(v: object) -> float:
    if isinstance(v, (int, float)):
        return max(0.5, min(float(v), 80.0))
    if isinstance(v, str):
        try:
            return max(0.5, min(float(v), 80.0))
        except (ValueError, TypeError):
            return 4.0
    return 4.0


def _coerce_description(v: object) -> str:
    if not v or (isinstance(v, str) and not v.strip()):
        return ""
    return str(v)


def _coerce_artifact_hint(v: object) -> object:
    """Accept string (title only) or dict with type coercion."""
    if isinstance(v, str):
        return {"type": "document", "title": v}
    if isinstance(v, dict):
        t = str(v.get("type", "document")).strip().lower()
        if t not in _VALID_ARTIFACT_TYPES:
            v["type"] = _ARTIFACT_TYPE_COERCE.get(t, "document")
        return v
    return v


class ArtifactHint(BaseModel):
    type: str = Field(description="One of: spreadsheet, document, checklist, email, visual, code")
    title: str = Field(description="Descriptive title like 'Venue Comparison Matrix'")


ArtifactHintInput = Annotated[ArtifactHint, BeforeValidator(_coerce_artifact_hint)]


class EnrichedTask(BaseModel):
    """Agent 2 output per task: full details."""
    title: str
    description: Annotated[str, BeforeValidator(_coerce_description)] = Field(
        default="", description="2-4 sentences, specific and actionable"
    )
    grouping_value: str = Field(description="Slug of the grouping option this task belongs to")
    order: int = Field(default=0, description="Task order within plot")
    status: Annotated[str, BeforeValidator(_coerce_status)] = Field(
        default="todo", description="One of: todo, in_progress, review, done, cancelled"
    )
    priority: Annotated[str | None, BeforeValidator(_coerce_priority)] = Field(
        default=None, description="One of: urgent, high, medium, low. Omit for routine tasks."
    )
    estimate_hours: Annotated[float, BeforeValidator(_coerce_estimate_hours)] = Field(
        default=4.0, description="Realistic hours estimate, 0.5-80"
    )
    blocked_by_titles: list[str] = Field(
        default_factory=list,
        description="EXACT titles of tasks that must complete before this one"
    )
    checklist: list[ChecklistItemInput] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    role: str | None = Field(
        default=None,
        description="Who does this: engineer, designer, pm, vendor, you, etc."
    )
    artifact_hints: list[ArtifactHintInput] = Field(default_factory=list)
    custom_property_values: list[TaskPropertyValue] = Field(
        default_factory=list,
        description="Values for custom properties defined at the plot level"
    )


class EnricherOutput(BaseModel):
    """Agent 2 output: all enriched tasks."""
    tasks: list[EnrichedTask]


class PlannerOutput(BaseModel):
    """Single-pass output: grouping property + fully-detailed tasks."""
    grouping: GroupingPropertyDef
    tasks: list[EnrichedTask]
    custom_properties: list[CustomPropertyDef] = Field(
        default_factory=list,
        description="2-5 contextually relevant custom properties for the plot"
    )


# =============================================================================
# VALIDATOR OUTPUT
# =============================================================================

class ValidationResult(BaseModel):
    """Agent 4 output: quality report."""
    passed: bool
    score: int = Field(description="0-100 quality score")
    failures: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    insights: dict = Field(default_factory=dict)


# =============================================================================
# CHAT INTENT & SURGEON OUTPUT
# =============================================================================

class PlotChatIntent(BaseModel):
    """Fast intent classification for plot-level chat."""
    intent: str = Field(description="One of: READ, MODIFY, PROGRESS, RESEARCH, REVIEW, COMMUNICATE, AMBIGUOUS")
    confidence: float = Field(description="0.0 to 1.0")
    reasoning: str = Field(description="Brief explanation")
    target_hint: str = Field(default="", description="For RESEARCH: task name fragment. For REVIEW: artifact name fragment.")


class ModifiedTask(BaseModel):
    """Surgeon step 3: a modified task."""
    original_title: str
    title: str
    description: str
    grouping_value: str = Field(description="Slug of the grouping option this task belongs to")
    checklist: list[ChecklistItemInput] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    custom_property_values: list[TaskPropertyValue] = Field(
        default_factory=list,
        description="Values for custom properties on this modified task"
    )


class NewTask(BaseModel):
    """Surgeon step 3: a new task to add."""
    title: str
    description: str
    grouping_value: str = Field(description="Slug of the grouping option this task belongs to")
    order: int
    status: Annotated[str, BeforeValidator(_coerce_status)] = "todo"
    priority: Annotated[str | None, BeforeValidator(_coerce_priority)] = None
    estimate_hours: Annotated[float, BeforeValidator(_coerce_estimate_hours)] = 4.0
    blocked_by_titles: list[str] = Field(default_factory=list)
    checklist: list[ChecklistItemInput] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    role: str | None = None
    artifact_hints: list[ArtifactHintInput] = Field(default_factory=list)
    custom_property_values: list[TaskPropertyValue] = Field(
        default_factory=list,
        description="Values for custom properties on this new task"
    )


class UnifiedSurgeonOutput(BaseModel):
    """Single-pass surgeon: classify + assess + update in one call."""
    summary: str = Field(description="Human-readable 1-3 sentence explanation for the user")
    change_type: str = Field(description="SCOPE_ADD|SCOPE_REMOVE|PARAMETER_CHANGE|TIMELINE_CHANGE|DETAIL_EXPAND|CONSTRAINT_CHANGE|REORDER")
    removed_titles: list[str] = Field(default_factory=list, description="Exact titles to remove")
    modified_tasks: list[ModifiedTask] = Field(default_factory=list)
    new_tasks: list[NewTask] = Field(default_factory=list)
    new_custom_properties: list[CustomPropertyDef] = Field(
        default_factory=list,
        description="New custom property definitions to add (only when change introduces new dimensions)"
    )


# =============================================================================
# CHAT RESPONSE (structured output from ChatAgent)
# =============================================================================

class ChatAction(BaseModel):
    """A single action the AI wants to perform on the task."""
    action: str = Field(
        description="One of: update_status, update_priority, toggle_checklist_item, "
                    "add_checklist_item, update_description, generate_artifact, update_due_date"
    )
    params: dict = Field(
        default_factory=dict,
        description="Action-specific parameters"
    )


class ChatResponse(BaseModel):
    """Structured chat response: conversational text + optional actions."""
    message: str = Field(description="Conversational markdown response to the user")
    actions: list[ChatAction] = Field(
        default_factory=list,
        description="Actions to execute on the task. Empty when just advising."
    )


# =============================================================================
# PROGRESS AGENT OUTPUT
# =============================================================================

class ProgressInsight(BaseModel):
    """A single actionable insight about plot progress."""
    type: str = Field(description="One of: overdue, ahead, bottleneck, risk, milestone, suggestion")
    severity: str = Field(default="info", description="One of: info, warning, critical")
    title: str = Field(description="Short headline, e.g. 'Phase 2 is falling behind'")
    detail: str = Field(description="1-3 sentence explanation with specific task/phase references")
    affected_tasks: list[str] = Field(default_factory=list, description="Titles of affected tasks")
    suggested_action: str = Field(default="", description="What the user should do about it")


class ProgressReport(BaseModel):
    """Full progress report for a plot."""
    summary: str = Field(description="2-3 sentence executive summary of plot progress")
    health_score: int = Field(description="0-100 overall health score")
    health_label: str = Field(description="One of: on_track, at_risk, behind, ahead, completed")
    insights: list[ProgressInsight] = Field(description="Actionable insights, ordered by severity")
    stats: dict = Field(default_factory=dict, description="Key statistics: completion_pct, overdue_count, etc.")


# =============================================================================
# RESEARCH AGENT OUTPUT
# =============================================================================

class ResearchSubtask(BaseModel):
    """A detailed subtask generated by the Research Agent."""
    title: str = Field(description="Action-oriented title, 4-10 words")
    description: str = Field(description="2-4 sentences, specific and actionable")
    estimate_hours: float = Field(description="Realistic hours estimate")
    priority: str | None = Field(default=None, description="One of: urgent, high, medium, low")


class ResearchResult(BaseModel):
    """Research Agent output: enriched understanding of a vague task."""
    enhanced_description: str = Field(description="Enriched 3-5 sentence description replacing the original")
    subtasks: list[ResearchSubtask] = Field(description="Detailed subtasks breaking down the work")
    recommendations: list[str] = Field(description="2-5 tool/approach recommendations")
    estimated_total_hours: float = Field(description="Total estimated hours for all subtasks")
    risks: list[str] = Field(default_factory=list, description="Potential risks or blockers")
    questions: list[str] = Field(default_factory=list, description="Questions to clarify with stakeholders")


# =============================================================================
# REVIEW AGENT OUTPUT
# =============================================================================

class ReviewIssue(BaseModel):
    """A quality issue found by the Review Agent."""
    type: str = Field(description="One of: missing, incomplete, inconsistent, quality, improvement")
    severity: str = Field(description="One of: critical, warning, suggestion")
    title: str = Field(description="Short description of the issue")
    detail: str = Field(description="Specific explanation of what's wrong and where")
    fix_suggestion: str = Field(default="", description="How to fix the issue")


class ReviewResult(BaseModel):
    """Review Agent output: quality assessment of an artifact or task."""
    score: int = Field(description="0-100 quality score")
    verdict: str = Field(description="One of: approved, needs_revision, major_issues")
    summary: str = Field(description="2-3 sentence quality summary")
    issues: list[ReviewIssue] = Field(default_factory=list, description="Issues found, ordered by severity")
    strengths: list[str] = Field(default_factory=list, description="What's done well")


# =============================================================================
# COMMUNICATION AGENT OUTPUT
# =============================================================================

class CommunicationOutput(BaseModel):
    """Communication Agent output: drafted communication content."""
    type: str = Field(description="One of: status_update, stakeholder_report, handoff, meeting_agenda, summary")
    title: str = Field(description="Title of the communication")
    content: str = Field(description="Full markdown content ready to share")
    audience: str = Field(description="Intended audience, e.g. 'stakeholders', 'team', 'client'")
    key_points: list[str] = Field(default_factory=list, description="3-5 key takeaways")


# =============================================================================
# AI PROPERTY FILL OUTPUT
# =============================================================================

class AIFillValue(BaseModel):
    """A single task's AI-generated property value."""
    id: str = Field(description="The task UUID")
    value: str | float | bool | None = Field(description="The generated value")


class AIFillResult(BaseModel):
    """Complete AI property fill result."""
    proposed_options: list[str] | None = Field(
        None, description="For SELECT without options: 3-7 proposed option labels"
    )
    values: list[AIFillValue] = Field(description="One value per task")
