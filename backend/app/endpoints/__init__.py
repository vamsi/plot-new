"""API endpoints package."""
from fastapi import APIRouter

from app.endpoints import (
    auth,
    users,
    workspaces,
    plots,
    phases,
    tasks,
    threads,
    attachments,
    collaborators,
    properties,
    public,
    dashboard,
    usage,
    integrations,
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
# WORKSPACE MANAGEMENT (kept for future Spaces feature)
# =============================================================================
router.include_router(workspaces.router, prefix="/workspaces", tags=["workspaces"])

# =============================================================================
# PLOT-SCOPED ROUTES (no workspace prefix)
# =============================================================================

router.include_router(plots.router, tags=["plots"])
router.include_router(phases.router, tags=["phases"])
router.include_router(properties.router, tags=["properties"])
router.include_router(tasks.router, tags=["tasks"])
router.include_router(threads.router, tags=["threads"])
router.include_router(attachments.router, tags=["attachments"])
router.include_router(collaborators.router, tags=["collaborators"])
router.include_router(dashboard.router, tags=["dashboard"])
router.include_router(usage.router, tags=["usage"])
router.include_router(integrations.router, tags=["integrations"])
router.include_router(ai.router, tags=["ai"])
