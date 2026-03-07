"""
Comment Endpoints
=================
CRUD for task comments + unified timeline + emoji reactions.
"""

import logging
from collections import defaultdict
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import and_, false, or_, select, exists
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import selectinload, aliased

from app.core.auth_context import AuthContext, require_auth
from app.models.base import utcnow
from app.models.task import Task, TaskActivity
from app.models.task_comment import TaskComment
from app.models.comment_reaction import CommentReaction
from app.models.enum import AuthorType, ContentType, ActivityType
from app.endpoints.dependencies import TaskDep, TaskWriteDep, CommentDep, CommentWriteDep
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.schemas.task_comment import (
    CommentCreate,
    CommentUpdate,
    CommentResponse,
    CommentAuthor,
    ReactionToggle,
    ReactionGroup,
    TimelineResponse,
    ActivityEntry,
    CommentEntry,
)
from app.services.events import emit_event

logger = logging.getLogger(__name__)

router = APIRouter()

TIMELINE_KIND_RANK = {
    "activity": 0,
    "comment": 1,
}


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def _comment_author(comment: TaskComment) -> Optional[CommentAuthor]:
    if comment.author_type != AuthorType.USER or not comment.user:
        return CommentAuthor(
            author_type=comment.author_type,
        )
    return CommentAuthor(
        id=comment.user.id,
        email=comment.user.email,
        full_name=getattr(comment.user, "full_name", None),
        avatar_url=getattr(comment.user, "avatar_url", None),
        author_type=comment.author_type,
    )


async def _get_reaction_groups(db, comment_ids: list[UUID], current_user_id: UUID) -> dict[UUID, list[ReactionGroup]]:
    """Bulk-load reactions for a list of comment IDs, grouped by emoji."""
    if not comment_ids:
        return {}
    result = await db.execute(
        select(CommentReaction.comment_id, CommentReaction.emoji, CommentReaction.user_id)
        .where(CommentReaction.comment_id.in_(comment_ids))
    )
    rows = result.all()

    # Group: comment_id -> emoji -> list of user_ids
    grouped: dict[UUID, dict[str, list[UUID]]] = defaultdict(lambda: defaultdict(list))
    for comment_id, emoji, user_id in rows:
        grouped[comment_id][emoji].append(user_id)

    out: dict[UUID, list[ReactionGroup]] = {}
    for cid, emoji_map in grouped.items():
        out[cid] = [
            ReactionGroup(
                emoji=emoji,
                count=len(uids),
                user_ids=uids,
                has_reacted=current_user_id in uids,
            )
            for emoji, uids in emoji_map.items()
        ]
    return out


async def _plot_member_ids(db, plot_id: UUID) -> set[UUID]:
    """Return all users who currently have access to a plot."""
    owner_result = await db.execute(
        select(Plot.created_by_id).where(Plot.id == plot_id)
    )
    owner_id = owner_result.scalar_one_or_none()

    collaborator_result = await db.execute(
        select(PlotCollaborator.user_id).where(
            PlotCollaborator.plot_id == plot_id,
            PlotCollaborator.user_id.isnot(None),
        )
    )

    member_ids = {row[0] for row in collaborator_result.all() if row[0]}
    if owner_id:
        member_ids.add(owner_id)
    return member_ids


async def _validate_mentions_for_plot(
    db,
    plot_id: UUID,
    mentioned_user_ids: list[UUID] | None,
) -> list[UUID]:
    """Deduplicate mentions and reject users outside the plot."""
    if not mentioned_user_ids:
        return []

    deduped: list[UUID] = []
    seen: set[UUID] = set()
    for user_id in mentioned_user_ids:
        if user_id in seen:
            continue
        seen.add(user_id)
        deduped.append(user_id)

    allowed_user_ids = await _plot_member_ids(db, plot_id)
    invalid_user_ids = [str(user_id) for user_id in deduped if user_id not in allowed_user_ids]
    if invalid_user_ids:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "invalid_mentions",
                "message": "Can only mention users who have access to this plot",
                "user_ids": invalid_user_ids,
            },
        )

    return deduped


def _encode_timeline_cursor(entry_type: str, created_at: datetime, entry_id: UUID) -> str:
    """Encode a stable merged-timeline cursor."""
    return f"{created_at.isoformat()}|{entry_type}|{entry_id}"


def _parse_timeline_cursor(cursor: str) -> tuple[datetime, str, UUID]:
    """Decode a cursor produced by _encode_timeline_cursor()."""
    parts = cursor.split("|", 2)
    if len(parts) != 3:
        raise HTTPException(status_code=400, detail="Invalid cursor format")

    try:
        created_at = datetime.fromisoformat(parts[0])
        entry_id = UUID(parts[2])
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid cursor format") from exc

    entry_type = parts[1]
    if entry_type not in TIMELINE_KIND_RANK:
        raise HTTPException(status_code=400, detail="Invalid cursor format")

    return created_at, entry_type, entry_id


def _apply_timeline_cursor(query, created_at_col, id_col, entry_type: str, cursor_data: tuple[datetime, str, UUID] | None):
    """Restrict a single stream to rows older than the merged cursor.

    Sort order is ``(created_at DESC, kind_rank DESC, id DESC)``.
    At the same timestamp higher-rank entries appear *first* (earlier page).

    * ``entry_rank < cursor_rank`` — this type sorts *after* the cursor
      type at the same timestamp, so all rows at that timestamp are older
      than the cursor and should be included.
    * ``entry_rank == cursor_rank`` — same type, use ``id`` as tiebreaker.
    * ``entry_rank > cursor_rank`` — this type sorted *before* the cursor,
      meaning it was already returned on a previous page. Exclude it at
      this timestamp entirely.
    """
    if cursor_data is None:
        return query

    cursor_dt, cursor_type, cursor_id = cursor_data
    entry_rank = TIMELINE_KIND_RANK[entry_type]
    cursor_rank = TIMELINE_KIND_RANK[cursor_type]

    if entry_rank < cursor_rank:
        same_timestamp_clause = created_at_col == cursor_dt
    elif entry_rank == cursor_rank:
        same_timestamp_clause = and_(created_at_col == cursor_dt, id_col < cursor_id)
    else:
        same_timestamp_clause = false()

    return query.where(
        or_(
            created_at_col < cursor_dt,
            same_timestamp_clause,
        )
    )


def _timeline_sort_key(entry: ActivityEntry | CommentEntry) -> tuple:
    """Shared ordering for merged timeline entries."""
    return (
        entry.created_at,
        TIMELINE_KIND_RANK[entry.type],
        entry.id.int,
    )


def _comment_to_response(
    comment: TaskComment,
    replies: list | None = None,
    reactions: list[ReactionGroup] | None = None,
) -> CommentResponse:
    reply_list = replies or []
    serialized_replies: list[CommentResponse] = []
    for reply in reply_list:
        if isinstance(reply, CommentResponse):
            serialized_replies.append(reply)
        else:
            serialized_replies.append(_comment_to_response(reply))
    return CommentResponse(
        id=comment.id,
        body=comment.body if not comment.deleted_at else "[deleted]",
        body_html=comment.body_html if not comment.deleted_at else None,
        author_type=comment.author_type,
        content_type=comment.content_type,
        structured_data=comment.structured_data if not comment.deleted_at else None,
        mentioned_user_ids=comment.mentioned_user_ids or [],
        mentions_agent=comment.mentions_agent,
        parent_comment_id=comment.parent_comment_id,
        deleted_at=comment.deleted_at,
        task_id=comment.task_id,
        user_id=comment.user_id,
        author=_comment_author(comment),
        reply_count=len(serialized_replies),
        replies=serialized_replies,
        reactions=reactions or [],
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )


# =============================================================================
# LIST / CREATE (under task)
# =============================================================================

@router.get("/tasks/{task_id}/comments", response_model=List[CommentResponse])
async def list_comments(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
    author_type: Optional[str] = Query(None),
    content_type: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List top-level comments on a task with nested replies."""
    query = (
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(
            TaskComment.task_id == task.id,
            TaskComment.parent_comment_id.is_(None),
        )
    )
    if author_type:
        query = query.where(TaskComment.author_type == author_type)
    if content_type:
        query = query.where(TaskComment.content_type == content_type)

    query = query.order_by(TaskComment.created_at.asc()).offset(offset).limit(limit)
    result = await auth.db.execute(query)
    top_level = result.scalars().all()

    if not top_level:
        return []

    # Load replies for these comments
    parent_ids = [c.id for c in top_level]
    reply_result = await auth.db.execute(
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(TaskComment.parent_comment_id.in_(parent_ids))
        .order_by(TaskComment.created_at.asc())
    )
    all_replies = reply_result.scalars().all()

    replies_map: dict[UUID, list] = {}
    for r in all_replies:
        replies_map.setdefault(r.parent_comment_id, []).append(r)

    # Bulk-load reactions for all comments + replies
    all_comment_ids = parent_ids + [r.id for r in all_replies]
    reactions_map = await _get_reaction_groups(auth.db, all_comment_ids, auth.user_id)

    return [
        _comment_to_response(
            c,
            replies=[
                _comment_to_response(r, reactions=reactions_map.get(r.id, []))
                for r in replies_map.get(c.id, [])
            ],
            reactions=reactions_map.get(c.id, []),
        )
        for c in top_level
    ]


@router.post("/tasks/{task_id}/comments", response_model=CommentResponse, status_code=201)
async def create_comment(
    data: CommentCreate,
    task: TaskWriteDep,
    background_tasks: BackgroundTasks,
    auth: AuthContext = Depends(require_auth),
):
    """Create a comment on a task."""
    # Validate parent_comment_id — must be on same task and not itself a reply
    if data.parent_comment_id:
        parent_result = await auth.db.execute(
            select(TaskComment).where(
                TaskComment.id == data.parent_comment_id,
                TaskComment.task_id == task.id,
            )
        )
        parent = parent_result.scalar_one_or_none()
        if not parent:
            raise HTTPException(status_code=400, detail="Parent comment not found on this task")
        if parent.parent_comment_id is not None:
            raise HTTPException(status_code=400, detail="Cannot reply to a reply (one level only)")
        if parent.deleted_at is not None:
            raise HTTPException(status_code=400, detail="Cannot reply to a deleted comment")

    mentioned_user_ids = await _validate_mentions_for_plot(
        auth.db,
        task.plot_id,
        data.mentioned_user_ids,
    )

    comment = TaskComment(
        body=data.body,
        body_html=data.body_html,
        author_type=AuthorType.USER,
        content_type=ContentType.TEXT,
        mentioned_user_ids=mentioned_user_ids,
        mentions_agent=data.mentions_agent,
        parent_comment_id=data.parent_comment_id,
        task_id=task.id,
        user_id=auth.user_id,
    )
    auth.db.add(comment)
    await auth.db.flush()

    # Activity log
    activity = TaskActivity(
        task_id=task.id,
        user_id=auth.user_id,
        activity_type=ActivityType.COMMENT_ADDED,
        description="Added a comment",
        extra_data={"comment_id": str(comment.id)},
    )
    auth.db.add(activity)

    await auth.db.commit()

    # Re-fetch with eager-loaded user for the response
    result = await auth.db.execute(
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(TaskComment.id == comment.id)
    )
    comment = result.scalar_one()

    # Emit event for notifications
    await emit_event(
        db=auth.db,
        event_type="comment.created",
        plot_id=task.plot_id,
        task_id=task.id,
        user_id=auth.user_id,
        payload={
            "comment_id": str(comment.id),
            "body_preview": data.body[:200],
            "mentioned_user_ids": [str(uid) for uid in mentioned_user_ids],
            "mentions_agent": data.mentions_agent,
            "parent_comment_id": str(data.parent_comment_id) if data.parent_comment_id else None,
            "author_type": "user",
            "task_title": task.title,
        },
    )

    # If @agent mentioned, trigger AI response as a background task
    if data.mentions_agent:
        from app.services.agent_mention_handler import handle_agent_mention
        background_tasks.add_task(handle_agent_mention, comment.id, task.id, task.plot_id)

    return _comment_to_response(comment)


# =============================================================================
# GET / UPDATE / DELETE (by comment_id)
# =============================================================================

@router.get("/comments/{comment_id}", response_model=CommentResponse)
async def get_comment(
    comment: CommentDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get a single comment with its replies."""
    # Re-fetch with eager-loaded user
    result = await auth.db.execute(
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(TaskComment.id == comment.id)
    )
    comment = result.scalar_one()

    reply_result = await auth.db.execute(
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(TaskComment.parent_comment_id == comment.id)
        .order_by(TaskComment.created_at.asc())
    )
    replies = reply_result.scalars().all()

    all_ids = [comment.id] + [r.id for r in replies]
    reactions_map = await _get_reaction_groups(auth.db, all_ids, auth.user_id)

    return _comment_to_response(
        comment,
        replies=[
            _comment_to_response(r, reactions=reactions_map.get(r.id, []))
            for r in replies
        ],
        reactions=reactions_map.get(comment.id, []),
    )


@router.patch("/comments/{comment_id}", response_model=CommentResponse)
async def update_comment(
    data: CommentUpdate,
    comment: CommentDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a comment. Author-only for human comments."""
    if comment.author_type != AuthorType.USER:
        raise HTTPException(status_code=403, detail="Cannot edit agent/system comments")
    if comment.user_id != auth.user_id:
        raise HTTPException(status_code=403, detail="Can only edit your own comments")
    if comment.deleted_at:
        raise HTTPException(status_code=400, detail="Cannot edit a deleted comment")

    update_data = data.model_dump(exclude_unset=True)
    if "mentioned_user_ids" in update_data:
        plot_id_result = await auth.db.execute(
            select(Task.plot_id).where(Task.id == comment.task_id)
        )
        plot_id = plot_id_result.scalar_one()
        update_data["mentioned_user_ids"] = await _validate_mentions_for_plot(
            auth.db,
            plot_id,
            update_data.get("mentioned_user_ids"),
        )

    for field, value in update_data.items():
        setattr(comment, field, value)

    await auth.db.commit()

    # Re-fetch with eager-loaded user for the response
    result = await auth.db.execute(
        select(TaskComment)
        .options(selectinload(TaskComment.user))
        .where(TaskComment.id == comment.id)
    )
    comment = result.scalar_one()
    return _comment_to_response(comment)


@router.delete("/comments/{comment_id}", status_code=204)
async def delete_comment(
    comment: CommentDep,
    auth: AuthContext = Depends(require_auth),
):
    """Soft-delete a comment. Author or plot owner can delete."""
    is_author = comment.author_type == AuthorType.USER and comment.user_id == auth.user_id

    if not is_author:
        # Check if user is plot owner
        task_result = await auth.db.execute(
            select(Task.plot_id).where(Task.id == comment.task_id)
        )
        plot_id = task_result.scalar_one_or_none()
        if plot_id:
            plot_result = await auth.db.execute(
                select(Plot.created_by_id).where(Plot.id == plot_id)
            )
            owner_id = plot_result.scalar_one_or_none()
            if owner_id != auth.user_id:
                raise HTTPException(status_code=403, detail="Only the author or plot owner can delete")
        else:
            raise HTTPException(status_code=403, detail="Only the author or plot owner can delete")

    comment.deleted_at = utcnow()
    await auth.db.commit()


# =============================================================================
# TIMELINE (unified comments + activities)
# =============================================================================

@router.get("/tasks/{task_id}/timeline", response_model=TimelineResponse)
async def get_task_timeline(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
    filter_type: Optional[str] = Query(None, alias="filter"),  # "comments", "activity", "agent"
    limit: int = Query(50, ge=1, le=200),
    cursor: Optional[str] = None,
):
    """Unified timeline: comments + activities interleaved by created_at."""
    cursor_data = _parse_timeline_cursor(cursor) if cursor else None

    entries_desc: list[ActivityEntry | CommentEntry] = []

    # Load comments
    if filter_type != "activity":
        comment_query = (
            select(TaskComment)
            .options(selectinload(TaskComment.user))
            .where(
                TaskComment.task_id == task.id,
                TaskComment.parent_comment_id.is_(None),
            )
        )
        if filter_type == "agent":
            # Show top-level comments that are agent-authored OR have an agent reply
            AgentReply = aliased(TaskComment)
            comment_query = comment_query.where(
                or_(
                    TaskComment.author_type == AuthorType.AGENT,
                    exists(
                        select(AgentReply.id).where(
                            AgentReply.parent_comment_id == TaskComment.id,
                            AgentReply.author_type == AuthorType.AGENT,
                        )
                    ),
                )
            )
        comment_query = _apply_timeline_cursor(
            comment_query,
            TaskComment.created_at,
            TaskComment.id,
            "comment",
            cursor_data,
        )
        comment_query = comment_query.order_by(TaskComment.created_at.desc(), TaskComment.id.desc()).limit(limit + 1)
        comment_result = await auth.db.execute(comment_query)
        comments = comment_result.scalars().all()

        # Load replies
        all_replies: list[TaskComment] = []
        if comments:
            parent_ids = [c.id for c in comments]
            reply_result = await auth.db.execute(
                select(TaskComment)
                .options(selectinload(TaskComment.user))
                .where(TaskComment.parent_comment_id.in_(parent_ids))
                .order_by(TaskComment.created_at.asc())
            )
            all_replies = reply_result.scalars().all()
            replies_map: dict[UUID, list] = {}
            for r in all_replies:
                replies_map.setdefault(r.parent_comment_id, []).append(r)
        else:
            replies_map = {}

        # Bulk-load reactions for all comments + replies
        all_comment_ids = [c.id for c in comments] + [r.id for r in all_replies if comments]
        reactions_map = await _get_reaction_groups(auth.db, all_comment_ids, auth.user_id) if all_comment_ids else {}

        for c in comments:
            c_replies = replies_map.get(c.id, [])
            entries_desc.append(CommentEntry(
                id=c.id,
                type="comment",
                body=c.body if not c.deleted_at else "[deleted]",
                body_html=c.body_html if not c.deleted_at else None,
                author_type=c.author_type,
                content_type=c.content_type,
                structured_data=c.structured_data if not c.deleted_at else None,
                mentioned_user_ids=c.mentioned_user_ids or [],
                mentions_agent=c.mentions_agent,
                parent_comment_id=c.parent_comment_id,
                deleted_at=c.deleted_at,
                task_id=c.task_id,
                user_id=c.user_id,
                author=_comment_author(c),
                reply_count=len(c_replies),
                replies=[
                    _comment_to_response(r, reactions=reactions_map.get(r.id, []))
                    for r in c_replies
                ],
                reactions=reactions_map.get(c.id, []),
                created_at=c.created_at,
                updated_at=c.updated_at,
            ))

    # Load activities
    if filter_type not in ("comments", "agent"):
        activity_query = (
            select(TaskActivity)
            .where(TaskActivity.task_id == task.id)
        )
        activity_query = _apply_timeline_cursor(
            activity_query,
            TaskActivity.created_at,
            TaskActivity.id,
            "activity",
            cursor_data,
        )
        activity_query = activity_query.order_by(TaskActivity.created_at.desc(), TaskActivity.id.desc()).limit(limit + 1)
        activity_result = await auth.db.execute(activity_query)
        activities = activity_result.scalars().all()

        for a in activities:
            entries_desc.append(ActivityEntry(
                id=a.id,
                type="activity",
                task_id=a.task_id,
                user_id=a.user_id,
                activity_type=a.activity_type,
                description=a.description,
                old_value=a.old_value,
                new_value=a.new_value,
                extra_data=a.extra_data or {},
                created_at=a.created_at,
                updated_at=a.updated_at,
            ))

    # Merge newest-first, slice, then return oldest-first for the UI.
    entries_desc.sort(key=_timeline_sort_key, reverse=True)
    has_more = len(entries_desc) > limit
    page_entries = entries_desc[:limit]

    next_cursor = None
    if has_more and page_entries:
        oldest_entry = page_entries[-1]
        next_cursor = _encode_timeline_cursor(
            oldest_entry.type,
            oldest_entry.created_at,
            oldest_entry.id,
        )

    return TimelineResponse(
        entries=sorted(page_entries, key=_timeline_sort_key),
        has_more=has_more,
        next_cursor=next_cursor,
    )


# =============================================================================
# REACTIONS
# =============================================================================

@router.post("/comments/{comment_id}/reactions", response_model=List[ReactionGroup])
async def toggle_reaction(
    data: ReactionToggle,
    comment: CommentDep,
    auth: AuthContext = Depends(require_auth),
):
    """Toggle an emoji reaction. Add if absent, remove if present."""
    delete_result = await auth.db.execute(
        CommentReaction.__table__.delete()
        .where(
            CommentReaction.comment_id == comment.id,
            CommentReaction.user_id == auth.user_id,
            CommentReaction.emoji == data.emoji,
        )
        .returning(CommentReaction.id)
    )
    deleted_reaction_id = delete_result.scalar_one_or_none()

    if deleted_reaction_id is None:
        await auth.db.execute(
            pg_insert(CommentReaction)
            .values(
                comment_id=comment.id,
                user_id=auth.user_id,
                emoji=data.emoji,
            )
            .on_conflict_do_nothing(
                index_elements=["comment_id", "user_id", "emoji"]
            )
        )

    await auth.db.commit()

    groups = await _get_reaction_groups(auth.db, [comment.id], auth.user_id)
    return groups.get(comment.id, [])


@router.get("/comments/{comment_id}/reactions", response_model=List[ReactionGroup])
async def list_reactions(
    comment: CommentDep,
    auth: AuthContext = Depends(require_auth),
):
    """List grouped reactions for a comment."""
    groups = await _get_reaction_groups(auth.db, [comment.id], auth.user_id)
    return groups.get(comment.id, [])
