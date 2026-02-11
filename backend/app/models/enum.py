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
    ATTACHMENT_ADDED = "attachment_added"
    DEPENDENCY_ADDED = "dependency_added"
    ASSIGNED = "assigned"


class AttachmentType(str, enum.Enum):
    """Types of attachments that can be attached to cards."""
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
    """User roles within a workspace (kept for future Spaces feature)."""
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"


class CollaboratorRole(str, enum.Enum):
    """Roles for plan collaborators."""
    EDITOR = "editor"
    VIEWER = "viewer"
