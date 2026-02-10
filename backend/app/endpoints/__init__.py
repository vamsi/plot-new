"""API endpoints package."""
from fastapi import APIRouter

from app.endpoints import (
    auth,
    users,
    workspaces,
    plans,
    phases,
    cards,
    threads,
    attachments,
    public,
)
from app.ai import endpoints as ai

router = APIRouter()

# =============================================================================
# PUBLIC ROUTES (no auth required)
# =============================================================================
router.include_router(auth.router, prefix="/auth", tags=["auth"])
router.include_router(users.router, prefix="/users", tags=["users"])
router.include_router(public.router, prefix="/public", tags=["public"])

# =============================================================================
# WORKSPACE MANAGEMENT
# =============================================================================
router.include_router(workspaces.router, prefix="/workspaces", tags=["workspaces"])

# =============================================================================
# WORKSPACE-SCOPED ROUTES
# All routes below are prefixed with /workspaces/{workspace_slug}
# This ensures workspace validation on every call
# =============================================================================

router.include_router(
    plans.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["plans"],
)

router.include_router(
    phases.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["phases"],
)

router.include_router(
    cards.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["cards"],
)

router.include_router(
    threads.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["threads"],
)

router.include_router(
    attachments.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["attachments"],
)

router.include_router(
    ai.router,
    prefix="/workspaces/{workspace_slug}",
    tags=["ai"],
)
