"""
AI Schemas
==========
Internal Pydantic models for LLM structured output.
These are NOT API schemas — they map LLM output → your existing DB models.
"""

from typing import Annotated
from pydantic import BaseModel, Field, BeforeValidator


# =============================================================================
# ROUTER OUTPUT
# =============================================================================

class Classification(BaseModel):
    """Agent 0 output: classify the prompt."""

    intent: str = Field(
        description="One of: build, launch, campaign, pipeline, roadmap, ops, event, create, learn, personal"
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
        description="One of: project, schedule, itinerary, calendar, routine, budget, curriculum, checklist"
    )
    icon: str = Field(
        default="",
        description="Single emoji that represents this plot (e.g. 🚀, 💒, 📱, 🎓)"
    )


# =============================================================================
# ARCHITECT OUTPUT
# =============================================================================

class PhaseDef(BaseModel):
    """A phase/group definition."""
    name: str = Field(description="Human-readable name like 'Venue & Logistics'")
    slug: str = Field(description="URL-safe slug like 'venue-logistics'")
    color: str = Field(description="Hex color like '#3B82F6'")
    description: str = Field(description="1-sentence phase description")


class TaskSkeleton(BaseModel):
    """A task skeleton — title + phase + order only."""
    title: str = Field(description="Action-oriented, 4-10 words, starts with a verb")
    phase_slug: str = Field(description="Phase slug this task belongs to")
    order: int = Field(description="Sort position within the plot (1-based)")


class ArchitectOutput(BaseModel):
    """Agent 1 output: plot structure."""
    phases: list[PhaseDef]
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


class PhaseProposalOutput(BaseModel):
    """Lightweight output: just phases, no tasks. Used for fast phase proposal."""
    phases: list[PhaseDef]
    custom_properties: list[CustomPropertyDef] = Field(
        default_factory=list,
        description="2-5 contextually relevant custom properties for the plot"
    )


class ClassificationWithPhases(BaseModel):
    """Combined output: classification + proposed phases in ONE LLM call.

    Merges Router + Phase Proposer to eliminate a sequential call (~3-8s saved).
    """

    intent: str = Field(
        description="One of: build, launch, campaign, pipeline, roadmap, ops, event, create, learn, personal"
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
        description="One of: project, schedule, itinerary, calendar, routine, budget, curriculum, checklist"
    )
    icon: str = Field(
        default="",
        description="Single emoji that represents this plot (e.g. 🚀, 💒, 📱, 🎓)"
    )
    phases: list[PhaseDef] = Field(
        description="Proposed phases for the plot"
    )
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


class ArtifactHint(BaseModel):
    type: str = Field(description="One of: spreadsheet, document, checklist, email, visual, code")
    title: str = Field(description="Descriptive title like 'Venue Comparison Matrix'")


class EnrichedTask(BaseModel):
    """Agent 2 output per task: full details."""
    title: str
    description: str = Field(description="2-4 sentences, specific and actionable")
    phase_slug: str
    order: int = Field(default=0, description="Task order within phase")
    status: str = Field(description="One of: todo, in_progress, done, blocked, cancelled")
    priority: str = Field(description="One of: critical, high, medium, low")
    estimate_hours: float = Field(description="Realistic hours estimate, 0.5-80")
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
    artifact_hints: list[ArtifactHint] = Field(default_factory=list)
    custom_property_values: list[TaskPropertyValue] = Field(
        default_factory=list,
        description="Values for custom properties defined at the plot level"
    )


class EnricherOutput(BaseModel):
    """Agent 2 output: all enriched tasks."""
    tasks: list[EnrichedTask]


class PlannerOutput(BaseModel):
    """Single-pass output: phases + fully-detailed tasks."""
    phases: list[PhaseDef]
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
# SURGEON OUTPUT
# =============================================================================

class ChangeClassification(BaseModel):
    """Surgeon step 1: classify the change."""
    change_type: str = Field(
        description="One of: SCOPE_ADD, SCOPE_REMOVE, PARAMETER_CHANGE, TIMELINE_CHANGE, DETAIL_EXPAND, CONSTRAINT_CHANGE, REORDER"
    )
    affected_groups: list[str] = Field(default_factory=list)
    estimated_affected_count: int = 0
    affects_timeline: bool = False
    description: str = ""


class PlotChatIntent(BaseModel):
    """Fast intent classification for plot-level chat."""
    intent: str = Field(description="One of: READ, MODIFY, PROGRESS, RESEARCH, REVIEW, COMMUNICATE, AMBIGUOUS")
    confidence: float = Field(description="0.0 to 1.0")
    reasoning: str = Field(description="Brief explanation")
    target_hint: str = Field(default="", description="For RESEARCH: task name fragment. For REVIEW: artifact name fragment.")


class TaskAssessment(BaseModel):
    """Surgeon step 2: assessment per task."""
    title: str
    affected: bool
    reason: str = ""
    action: str = Field(
        default="keep",
        description="One of: keep, modify, remove"
    )


class SurgeonAssessmentOutput(BaseModel):
    """Surgeon step 2: all assessments."""
    assessments: list[TaskAssessment]


class ModifiedTask(BaseModel):
    """Surgeon step 3: a modified task."""
    original_title: str
    title: str
    description: str
    phase_slug: str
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
    phase_slug: str
    order: int
    status: str = "todo"
    priority: str = "medium"
    estimate_hours: float = 4.0
    blocked_by_titles: list[str] = Field(default_factory=list)
    checklist: list[ChecklistItemInput] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    role: str | None = None
    artifact_hints: list[ArtifactHint] = Field(default_factory=list)
    custom_property_values: list[TaskPropertyValue] = Field(
        default_factory=list,
        description="Values for custom properties on this new task"
    )


class SurgeonUpdateOutput(BaseModel):
    """Surgeon step 3: modifications + new tasks."""
    modified_tasks: list[ModifiedTask] = Field(default_factory=list)
    new_tasks: list[NewTask] = Field(default_factory=list)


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

# =============================================================================
# ARTIFACT CONTENT SCHEMAS (per-type structured output)
# =============================================================================

class DocumentSection(BaseModel):
    """A section within a generated document."""
    heading: str = Field(description="Section heading")
    content: str = Field(description="Section content in markdown")


class SpreadsheetContent(BaseModel):
    """Structured content for spreadsheet artifacts."""
    headers: list[str] = Field(description="Column headers")
    rows: list[list[str]] = Field(description="Data rows, each row matches headers length")


class DocumentContent(BaseModel):
    """Structured content for document artifacts."""
    sections: list[DocumentSection] = Field(description="Document sections with heading + content")


class ChecklistContentItem(BaseModel):
    """A single checklist item."""
    title: str = Field(description="The checklist item text")
    checked: bool = Field(default=False, description="Whether the item is checked")
    category: str | None = Field(default=None, description="Optional category/grouping")


class ChecklistContent(BaseModel):
    """Structured content for checklist artifacts."""
    items: list[ChecklistContentItem] = Field(description="Checklist items")


class EmailContent(BaseModel):
    """Structured content for email draft artifacts."""
    subject: str = Field(description="Email subject line")
    to: str = Field(default="recipient@example.com", description="Recipient email")
    body: str = Field(description="Email body in markdown")


class CodeContent(BaseModel):
    """Structured content for code artifacts."""
    filename: str = Field(description="Suggested filename (e.g., 'script.py')")
    language: str = Field(description="Programming language (e.g., 'python', 'javascript')")
    content: str = Field(description="The code content")


class VisualContent(BaseModel):
    """Structured content for visual/diagram artifacts."""
    description: str = Field(description="Description of the visual")
    layout: str = Field(description="Layout type (e.g., 'flowchart', 'grid', 'hierarchy')")
    elements: list[dict] = Field(default_factory=list, description="Visual elements")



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
    priority: str = Field(default="medium", description="One of: critical, high, medium, low")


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
