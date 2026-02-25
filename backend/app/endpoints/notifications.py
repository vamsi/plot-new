"""Notification endpoints — list, read, dismiss, and scan for new notifications."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, func, update

from app.core.auth_context import AuthContext, require_auth
from app.models import Notification
from app.services.proactive_engine import scan_user_plots

router = APIRouter(prefix="/notifications")


# =============================================================================
# SCHEMAS
# =============================================================================

class NotificationResponse(BaseModel):
    id: str
    plot_id: str
    task_id: str | None
    notification_type: str
    title: str
    body: str
    action_label: str | None
    action_url: str | None
    metadata: dict
    is_read: bool
    created_at: str

    model_config = {"from_attributes": True}


class NotificationListResponse(BaseModel):
    notifications: list[NotificationResponse]
    unread_count: int


class ScanResponse(BaseModel):
    new_notifications: int


# =============================================================================
# HELPERS
# =============================================================================

def _notif_to_response(n: Notification) -> NotificationResponse:
    return NotificationResponse(
        id=str(n.id),
        plot_id=str(n.plot_id),
        task_id=str(n.task_id) if n.task_id else None,
        notification_type=str(n.notification_type),
        title=n.title,
        body=n.body,
        action_label=n.action_label,
        action_url=n.action_url,
        metadata=n.extra_data or {},
        is_read=n.is_read,
        created_at=n.created_at.isoformat() if n.created_at else "",
    )


# =============================================================================
# ENDPOINTS
# =============================================================================

@router.get("", response_model=NotificationListResponse)
async def list_notifications(
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(default=20, ge=1, le=100),
    unread_only: bool = Query(default=False),
):
    """List notifications for the authenticated user."""
    query = (
        select(Notification)
        .where(Notification.user_id == auth.user_id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
    )
    if unread_only:
        query = query.where(Notification.is_read == False)  # noqa: E712

    result = await auth.db.execute(query)
    notifications = list(result.scalars().all())

    # Unread count
    count_result = await auth.db.execute(
        select(func.count(Notification.id))
        .where(Notification.user_id == auth.user_id, Notification.is_read == False)  # noqa: E712
    )
    unread_count = count_result.scalar() or 0

    return NotificationListResponse(
        notifications=[_notif_to_response(n) for n in notifications],
        unread_count=unread_count,
    )


@router.post("/read-all")
async def mark_all_read(
    auth: AuthContext = Depends(require_auth),
):
    """Mark all notifications as read."""
    await auth.db.execute(
        update(Notification)
        .where(Notification.user_id == auth.user_id, Notification.is_read == False)  # noqa: E712
        .values(is_read=True, read_at=datetime.utcnow())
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
        notif.read_at = datetime.utcnow()
        await auth.db.commit()
    return {"ok": True}
