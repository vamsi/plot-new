// =============================================================================
// WORKSPACE PROVIDER
// Provides workspace context to all authenticated routes - like Django's abstract model
// =============================================================================

import { createContext, useContext, useEffect, useMemo } from 'react'
import { useParams, useNavigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { usePlanStore } from '@/stores/plan-store'

// =============================================================================
// TYPES
// =============================================================================

interface Workspace {
  id: string
  name: string
  slug: string
  tier: 'free' | 'pro' | 'team' | 'enterprise'
}

interface WorkspaceContextValue {
  workspace: Workspace
  workspaceSlug: string
  workspaceId: string
}

// =============================================================================
// CONTEXT
// =============================================================================

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

// =============================================================================
// HOOK - Use this in any component that needs workspace context
// =============================================================================

// eslint-disable-next-line react-refresh/only-export-components -- hook must be co-located with provider
export function useWorkspace() {
  const context = useContext(WorkspaceContext)
  if (!context) {
    throw new Error(
      'useWorkspace must be used within WorkspaceProvider. ' +
      'Wrap your route with <WorkspaceRoute> or ensure the route has :workspaceSlug param.'
    )
  }
  return context
}

// =============================================================================
// PROVIDER COMPONENT - Wraps all workspace routes
// =============================================================================

export function WorkspaceProvider() {
  const navigate = useNavigate()
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>()

  const {
    isAuthenticated,
    authChecked,
    user,
    workspaces,
    currentWorkspace,
    setCurrentWorkspace
  } = useAuthStore()

  const { clearStore: clearPlanStore } = usePlanStore()

  // Find workspace from URL slug
  const workspace = useMemo(() => {
    return workspaces.find(w => w.slug === workspaceSlug)
  }, [workspaces, workspaceSlug])

  // Sync URL workspace with store
  useEffect(() => {
    // Wait for auth check to complete before making any redirect decisions
    if (!authChecked) {
      return
    }

    if (!isAuthenticated) {
      navigate('/login', { replace: true })
      return
    }

    if (user && !user.isOnboarded) {
      navigate('/onboarding', { replace: true })
      return
    }

    if (!workspaceSlug) {
      // No workspace in URL - redirect to first workspace or create one
      if (workspaces.length > 0) {
        const defaultWorkspace = currentWorkspace || workspaces[0]
        navigate(`/${defaultWorkspace.slug}/new`, { replace: true })
      } else {
        navigate('/create-workspace', { replace: true })
      }
      return
    }

    if (!workspace) {
      // Invalid workspace slug - redirect to first valid workspace
      if (workspaces.length > 0) {
        navigate(`/${workspaces[0].slug}/new`, { replace: true })
      } else {
        navigate('/create-workspace', { replace: true })
      }
      return
    }

    // Workspace changed - sync store and clear stale data
    if (currentWorkspace?.slug !== workspaceSlug) {
      clearPlanStore() // Clear plans from previous workspace
      setCurrentWorkspace(workspaceSlug)
    }
  }, [
    authChecked,
    isAuthenticated,
    user,
    workspaceSlug,
    workspace,
    workspaces,
    currentWorkspace,
    setCurrentWorkspace,
    clearPlanStore,
    navigate
  ])

  // Don't render children until auth check completes and workspace is validated
  if (!authChecked || !isAuthenticated || !workspace) {
    return null
  }

  const contextValue: WorkspaceContextValue = {
    workspace,
    workspaceSlug: workspace.slug,
    workspaceId: workspace.id,
  }

  return (
    <WorkspaceContext.Provider value={contextValue}>
      <Outlet />
    </WorkspaceContext.Provider>
  )
}
