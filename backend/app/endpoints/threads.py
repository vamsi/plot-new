"""
Thread Endpoints
================
All thread operations. Workspace prefix added at registration.
"""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.thread import Thread, Message
from app.endpoints.dependencies import PlanDep, PlanWriteDep, CardDep, CardWriteDep, ThreadDep, ThreadWriteDep
from app.schemas import (
    ThreadCreate,
    ThreadUpdate,
    ThreadResponse,
    MessageCreate,
    MessageResponse,
    ChatRequest,
    ChatResponse,
)

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def thread_to_response(thread: Thread, message_count: int = 0) -> ThreadResponse:
    return ThreadResponse(
        id=thread.id,
        card_id=thread.card_id,
        plan_id=thread.plan_id,
        title=thread.title,
        is_active=thread.is_active,
        is_primary=thread.is_primary,
        model=thread.model,
        created_by_id=thread.created_by_id,
        message_count=message_count,
        created_at=thread.created_at,
        updated_at=thread.updated_at,
    )


# =============================================================================
# LIST / CREATE (under card)
# =============================================================================

@router.get("/cards/{card_id}/threads", response_model=List[ThreadResponse])
async def list_threads(
    card: CardDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all threads for a card."""
    result = await workspace.db.execute(
        select(Thread)
        .where(Thread.card_id == card.id)
        .order_by(Thread.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    threads = result.scalars().all()

    return [thread_to_response(t) for t in threads]


@router.post("/cards/{card_id}/threads", response_model=ThreadResponse, status_code=201)
async def create_thread(
    data: ThreadCreate,
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Create a new thread for the card."""
    thread = Thread(
        card_id=card.id,
        title=data.title,
        system_prompt=data.system_prompt,
        context=data.context,
        model=data.model,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(thread)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(thread)

    return thread_to_response(thread)


# =============================================================================
# LIST / CREATE (under plan)
# =============================================================================

@router.get("/plans/{plan_id}/threads", response_model=List[ThreadResponse])
async def list_plan_threads(
    plan: PlanDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all threads for a plan."""
    result = await workspace.db.execute(
        select(Thread)
        .where(Thread.plan_id == plan.id)
        .order_by(Thread.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    threads = result.scalars().all()

    return [thread_to_response(t) for t in threads]


@router.post("/plans/{plan_id}/threads", response_model=ThreadResponse, status_code=201)
async def create_plan_thread(
    data: ThreadCreate,
    plan: PlanWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Create a new thread for the plan."""
    thread = Thread(
        plan_id=plan.id,
        title=data.title,
        system_prompt=data.system_prompt,
        context=data.context,
        model=data.model,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(thread)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(thread)

    return thread_to_response(thread)


# =============================================================================
# GET / UPDATE / DELETE (by thread_id)
# =============================================================================

@router.get("/threads/{thread_id}", response_model=ThreadResponse)
async def get_thread(thread: ThreadDep):  # Auto-validated
    """Get thread by ID."""
    return thread_to_response(thread)


@router.patch("/threads/{thread_id}", response_model=ThreadResponse)
async def update_thread(
    data: ThreadUpdate,
    thread: ThreadWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Update a thread."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(thread, field, value)

    await workspace.db.commit()
    await workspace.db.refresh(thread)
    return thread_to_response(thread)


@router.delete("/threads/{thread_id}", status_code=204)
async def delete_thread(
    thread: ThreadWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Delete a thread."""
    await workspace.db.delete(thread)
    await workspace.db.commit()


# =============================================================================
# MESSAGES & CHAT
# =============================================================================

@router.get("/threads/{thread_id}/messages", response_model=List[MessageResponse])
async def list_messages(
    thread: ThreadDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """List all messages in a thread."""
    result = await workspace.db.execute(
        select(Message)
        .where(Message.thread_id == thread.id)
        .order_by(Message.created_at)
    )
    messages = result.scalars().all()

    return [
        MessageResponse(
            id=m.id,
            thread_id=m.thread_id,
            role=m.role,
            content=m.content,
            model=m.model,
            tokens_used=m.tokens_used,
            attachment_ids=m.attachment_ids or [],
            metadata=m.extra_data or {},
            user_id=m.user_id,
            created_at=m.created_at,
            updated_at=m.updated_at,
        )
        for m in messages
    ]


@router.post("/threads/{thread_id}/messages", response_model=MessageResponse, status_code=201)
async def create_message(
    data: MessageCreate,
    thread: ThreadWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Add a message to a thread."""
    message = Message(
        thread_id=thread.id,
        role=data.role,
        content=data.content,
        user_id=workspace.user_id,
    )
    workspace.db.add(message)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(message)

    return MessageResponse(
        id=message.id,
        thread_id=message.thread_id,
        role=message.role,
        content=message.content,
        model=message.model,
        tokens_used=message.tokens_used,
        attachment_ids=message.attachment_ids or [],
        metadata=message.extra_data or {},
        user_id=message.user_id,
        created_at=message.created_at,
        updated_at=message.updated_at,
    )


@router.post("/threads/{thread_id}/chat", response_model=ChatResponse)
async def chat(
    data: ChatRequest,
    thread: ThreadWriteDep,  # Auto-validated + write permission
):
    """Send a message and get AI response."""
    # TODO: Implement AI chat with attachment generation
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="AI chat not implemented yet"
    )
