"""Notification endpoints — list, read, archive, delete, and scan."""

from app.models.base import utcnow
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select, func, update, and_, or_

from app.core.auth_context import AuthContext, require_auth
from app.models import Notification
from app.models.user import User
from app.services.proactive_engine import scan_user_plots

router = APIRouter(prefix="/notifications")


# =============================================================================
# SCHEMAS
# =============================================================================

class NotificationResponse(BaseModel):
    id: str
    plot_id: str
    task_id: str | None
    actor_id: str | None
    actor_name: str | None
    notification_type: str
    title: str
    body: str
    action_label: str | None
    action_url: str | None
    metadata: dict
    is_read: bool
    is_archived: bool
    created_at: str

    model_config = {"from_attributes": True}


class NotificationPageResponse(BaseModel):
    notifications: list[NotificationResponse]
    unread_count: int
    next_cursor: str | None


class UnreadCountResponse(BaseModel):
    unread_count: int


class ScanResponse(BaseModel):
    new_notifications: int


# =============================================================================
# HELPERS
# =============================================================================

def _notif_to_response(n: Notification, actor_name: str | None = None) -> NotificationResponse:
    return NotificationResponse(
        id=str(n.id),
        plot_id=str(n.plot_id),
        task_id=str(n.task_id) if n.task_id else None,
        actor_id=str(n.actor_id) if n.actor_id else None,
        actor_name=actor_name,
        notification_type=str(n.notification_type),
        title=n.title,
        body=n.body,
        action_label=n.action_label,
        action_url=n.action_url,
        metadata=n.extra_data or {},
        is_read=n.is_read,
        is_archived=n.is_archived,
        created_at=n.created_at.isoformat() if n.created_at else "",
    )


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("", response_model=NotificationPageResponse)
async def list_notifications(
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, description="Composite cursor (datetime|id) for pagination"),
    notification_type: str | None = Query(default=None, alias="type"),
    plot_id: str | None = Query(default=None),
    archived: bool = Query(default=False),
    unread_only: bool = Query(default=False),
):
    """List notifications with cursor-based pagination and filtering."""
    filters = [
        Notification.user_id == auth.user_id,
        Notification.is_archived == archived,
    ]

    if unread_only:
        filters.append(Notification.is_read == False)  # noqa: E712

    if notification_type:
        filters.append(Notification.notification_type == notification_type)

    if plot_id:
        filters.append(Notification.plot_id == plot_id)

    if cursor:
        parts = cursor.split("|", 1)
        if len(parts) != 2:
            raise HTTPException(status_code=400, detail="Invalid cursor format")
        try:
            cursor_dt = datetime.fromisoformat(parts[0])
            cursor_id = UUID(parts[1])
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Invalid cursor format")
        filters.append(
            or_(
                Notification.created_at < cursor_dt,
                and_(Notification.created_at == cursor_dt, Notification.id < cursor_id),
            )
        )

    query = (
        select(Notification)
        .where(and_(*filters))
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit + 1)  # Fetch one extra to determine if there's more
    )

    result = await auth.db.execute(query)
    notifications = list(result.scalars().all())

    # Determine next_cursor
    has_more = len(notifications) > limit
    if has_more:
        notifications = notifications[:limit]

    next_cursor = None
    if has_more and notifications:
        last = notifications[-1]
        next_cursor = f"{last.created_at.isoformat()}|{last.id}"

    # Batch-load actor names
    actor_ids = {n.actor_id for n in notifications if n.actor_id}
    actor_names: dict[UUID, str] = {}
    if actor_ids:
        actor_result = await auth.db.execute(
            select(User.id, User.full_name, User.email).where(User.id.in_(actor_ids))
        )
        for row in actor_result.all():
            actor_names[row[0]] = row[1] or row[2]

    # Unread count (non-archived only)
    count_result = await auth.db.execute(
        select(func.count(Notification.id))
        .where(
            Notification.user_id == auth.user_id,
            Notification.is_read == False,  # noqa: E712
            Notification.is_archived == False,  # noqa: E712
        )
    )
    unread_count = count_result.scalar() or 0

    return NotificationPageResponse(
        notifications=[
            _notif_to_response(n, actor_names.get(n.actor_id))
            for n in notifications
        ],
        unread_count=unread_count,
        next_cursor=next_cursor,
    )


@router.get("/unread-count", response_model=UnreadCountResponse)
async def get_unread_count(
    auth: AuthContext = Depends(require_auth),
):
    """Lightweight endpoint for polling unread badge count."""
    result = await auth.db.execute(
        select(func.count(Notification.id))
        .where(
            Notification.user_id == auth.user_id,
            Notification.is_read == False,  # noqa: E712
            Notification.is_archived == False,  # noqa: E712
        )
    )
    return UnreadCountResponse(unread_count=result.scalar() or 0)


@router.post("/read-all")
async def mark_all_read(
    auth: AuthContext = Depends(require_auth),
):
    """Mark all notifications as read."""
    await auth.db.execute(
        update(Notification)
        .where(
            Notification.user_id == auth.user_id,
            Notification.is_read == False,  # noqa: E712
        )
        .values(is_read=True, read_at=utcnow())
    )
    await auth.db.commit()
    return {"ok": True}


@router.post("/archive-all-read")
async def archive_all_read(
    auth: AuthContext = Depends(require_auth),
):
    """Archive all read notifications."""
    await auth.db.execute(
        update(Notification)
        .where(
            Notification.user_id == auth.user_id,
            Notification.is_read == True,  # noqa: E712
            Notification.is_archived == False,  # noqa: E712
        )
        .values(is_archived=True)
    )
    await auth.db.commit()
    return {"ok": True}


@router.post("/scan", response_model=ScanResponse)
async def scan_notifications(
    auth: AuthContext = Depends(require_auth),
):
    """Scan all user's plots and generate new notifications."""
    new_notifications = await scan_user_plots(auth.db, auth.user_id)
    return ScanResponse(new_notifications=len(new_notifications))


@router.post("/{notification_id}/read")
async def mark_read(
    notification_id: UUID,
    auth: AuthContext = Depends(require_auth),
):
    """Mark a single notification as read."""
    result = await auth.db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == auth.user_id,
        )
    )
    notif = result.scalar_one_or_none()
    if notif:
        notif.is_read = True
        notif.read_at = utcnow()
        await auth.db.commit()
    return {"ok": True}


@router.post("/{notification_id}/archive")
async def archive_notification(
    notification_id: UUID,
    auth: AuthContext = Depends(require_auth),
):
    """Archive a single notification."""
    result = await auth.db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == auth.user_id,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_archived = True
    await auth.db.commit()
    return {"ok": True}


@router.delete("/{notification_id}")
async def delete_notification(
    notification_id: UUID,
    auth: AuthContext = Depends(require_auth),
):
    """Hard delete a single notification (must be archived first)."""
    result = await auth.db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == auth.user_id,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if not notif.is_archived:
        raise HTTPException(status_code=400, detail="Archive the notification before deleting")
    await auth.db.delete(notif)
    await auth.db.commit()
    return {"ok": True}
