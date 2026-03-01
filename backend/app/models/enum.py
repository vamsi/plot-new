"""Enums used across the application."""
import enum


class TaskStatus(str, enum.Enum):
    """Status of a task."""
    TODO = "todo"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    BLOCKED = "blocked"
    CANCELLED = "cancelled"


class TaskPriority(str, enum.Enum):
    """Priority levels for tasks."""
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class ActivityType(str, enum.Enum):
    """Types of activities on a task."""
    CREATED = "created"
    UPDATED = "updated"
    STATUS_CHANGED = "status_changed"
    COMMENT_ADDED = "comment_added"
    ARTIFACT_ADDED = "artifact_added"
    DEPENDENCY_ADDED = "dependency_added"
    ASSIGNED = "assigned"


class ArtifactType(str, enum.Enum):
    """Types of artifacts that can be generated for tasks."""
    SPREADSHEET = "spreadsheet"
    DOCUMENT = "document"
    CHECKLIST = "checklist"
    EMAIL = "email"
    VISUAL = "visual"
    CODE = "code"
    CUSTOM = "custom"


class MessageRole(str, enum.Enum):
    """Role of message sender in a thread."""
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"


class PlotStatus(str, enum.Enum):
    """Status of a plot (generation lifecycle)."""
    GENERATING = "generating"
    ACTIVE = "active"
    FAILED = "failed"


class PlotIntent(str, enum.Enum):
    """Intent/type of a plot."""
    BUILD = "build"
    LAUNCH = "launch"
    CAMPAIGN = "campaign"
    PIPELINE = "pipeline"
    ROADMAP = "roadmap"
    OPS = "ops"
    EVENT = "event"
    CREATE = "create"
    LEARN = "learn"
    RESEARCH = "research"
    TRAVEL = "travel"
    PERSONAL = "personal"


class CollaboratorRole(str, enum.Enum):
    """Roles for plot collaborators."""
    EDITOR = "editor"
    VIEWER = "viewer"


class PropertyType(str, enum.Enum):
    """Types of property definitions."""
    SELECT = "select"
    MULTI_SELECT = "multi_select"
    TEXT = "text"
    NUMBER = "number"
    DATE = "date"
    CHECKBOX = "checkbox"
    URL = "url"
    PERSON = "person"
