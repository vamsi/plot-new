"""Enums used across the application."""
import enum


class CardStatus(str, enum.Enum):
    """Status of a card/task."""
    TODO = "todo"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    BLOCKED = "blocked"
    CANCELLED = "cancelled"


class CardPriority(str, enum.Enum):
    """Priority levels for cards."""
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class ActivityType(str, enum.Enum):
    """Types of activities on a card."""
    CREATED = "created"
    UPDATED = "updated"
    STATUS_CHANGED = "status_changed"
    COMMENT_ADDED = "comment_added"
    ARTIFACT_ADDED = "artifact_added"
    DEPENDENCY_ADDED = "dependency_added"
    ASSIGNED = "assigned"


class ArtifactType(str, enum.Enum):
    """Types of artifacts that can be attached to cards."""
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


class PlanPhase(str, enum.Enum):
    """Default phases for a plan."""
    FOUNDATION = "foundation"
    CORE = "core"
    DETAILS = "details"
    LOGISTICS = "logistics"
    SPRINT = "sprint"
    FINAL = "final"


class PlanStatus(str, enum.Enum):
    """Status of a plan (generation lifecycle)."""
    GENERATING = "generating"
    ACTIVE = "active"
    FAILED = "failed"


class PlanIntent(str, enum.Enum):
    """Intent/type of a plan."""
    BUILD = "build"
    LAUNCH = "launch"
    CAMPAIGN = "campaign"
    PIPELINE = "pipeline"
    ROADMAP = "roadmap"
    OPS = "ops"
    EVENT = "event"
    CREATE = "create"
    LEARN = "learn"
    PERSONAL = "personal"


class WorkspaceRole(str, enum.Enum):
    """User roles within a workspace."""
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"
