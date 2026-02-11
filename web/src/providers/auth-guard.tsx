// =============================================================================
// AUTH GUARD
// Simple auth guard that replaces WorkspaceProvider.
// Redirects unauthenticated users to login, un-onboarded users to onboarding.
// =============================================================================

import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'

export function AuthGuard() {
  const { isAuthenticated, authChecked, user } = useAuthStore()

  // Wait for initial auth check to complete
  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (user && !user.isOnboarded) {
    return <Navigate to="/onboarding" replace />
  }

  return <Outlet />
}
