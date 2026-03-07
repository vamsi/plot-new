"""Task comment schemas."""
from datetime import datetime
from typing import Optional, List
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import AuthorType, ContentType, ActivityType


class CommentCreate(BaseSchema):
    """Schema for creating a comment."""
    body: str = Field(..., min_length=1)
    body_html: Optional[str] = None
    parent_comment_id: Optional[UUID] = None
    mentioned_user_ids: List[UUID] = []
    mentions_agent: bool = False


class CommentUpdate(BaseSchema):
    """Schema for updating a comment."""
    body: Optional[str] = Field(None, min_length=1)
    body_html: Optional[str] = None
    mentioned_user_ids: Optional[List[UUID]] = None


class ReactionToggle(BaseSchema):
    """Toggle a reaction on a comment."""
    emoji: str = Field(..., min_length=1, max_length=16)


class ReactionGroup(BaseSchema):
    """Grouped reaction summary."""
    emoji: str
    count: int
    user_ids: List[UUID]
    has_reacted: bool = False


class CommentAuthor(BaseSchema):
    """Lightweight author info."""
    id: Optional[UUID] = None
    email: Optional[str] = None
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    author_type: AuthorType


class CommentResponse(BaseResponseSchema):
    """Full comment response."""
    body: str
    body_html: Optional[str] = None
    author_type: AuthorType
    content_type: ContentType
    structured_data: Optional[dict] = None
    mentioned_user_ids: List[UUID] = []
    mentions_agent: bool = False
    parent_comment_id: Optional[UUID] = None
    deleted_at: Optional[datetime] = None
    task_id: UUID
    user_id: Optional[UUID] = None
    author: Optional[CommentAuthor] = None
    reply_count: int = 0
    replies: List["CommentResponse"] = []
    reactions: List[ReactionGroup] = []


class AgentCommentCreate(BaseSchema):
    """Internal schema for agent comment service."""
    body: str
    content_type: ContentType = ContentType.AGENT_UPDATE
    structured_data: Optional[dict] = None
    reply_to_comment_id: Optional[UUID] = None


class ActivityEntry(BaseSchema):
    """Activity in the timeline."""
    id: UUID
    type: str = "activity"
    task_id: UUID
    user_id: Optional[UUID] = None
    activity_type: ActivityType
    description: Optional[str] = None
    old_value: Optional[dict] = None
    new_value: Optional[dict] = None
    extra_data: dict = {}
    created_at: datetime
    updated_at: datetime


class CommentEntry(BaseSchema):
    """Comment in the timeline."""
    id: UUID
    type: str = "comment"
    body: str
    body_html: Optional[str] = None
    author_type: AuthorType
    content_type: ContentType
    structured_data: Optional[dict] = None
    mentioned_user_ids: List[UUID] = []
    mentions_agent: bool = False
    parent_comment_id: Optional[UUID] = None
    deleted_at: Optional[datetime] = None
    task_id: UUID
    user_id: Optional[UUID] = None
    author: Optional[CommentAuthor] = None
    reply_count: int = 0
    replies: List[CommentResponse] = []
    reactions: List[ReactionGroup] = []
    created_at: datetime
    updated_at: datetime


class TimelineResponse(BaseSchema):
    """Unified timeline: activities + comments."""
    entries: List[ActivityEntry | CommentEntry]
    has_more: bool = False
    next_cursor: Optional[str] = None
