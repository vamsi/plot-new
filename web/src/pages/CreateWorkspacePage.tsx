// =============================================================================
// CREATE WORKSPACE PAGE
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertCircle, Loader2, Sparkles, ArrowLeft } from 'lucide-react'

export function CreateWorkspacePage() {
  const navigate = useNavigate()
  const { isAuthenticated, user, isLoading, error, createWorkspace, clearError } = useAuthStore()

  const [workspaceName, setWorkspaceName] = useState('')

  // Redirect if not authenticated or not onboarded
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login')
    } else if (user && !user.isOnboarded) {
      navigate('/onboarding')
    }
  }, [isAuthenticated, user, navigate])

  // Clear error when input changes
  useEffect(() => {
    if (error) clearError()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only trigger on input changes, not on error/clearError changes
  }, [workspaceName])

  const handleCreate = async () => {
    if (!workspaceName.trim()) return

    const result = await createWorkspace(workspaceName.trim())
    if (result.success && result.workspaceSlug) {
      navigate(`/${result.workspaceSlug}`)
    }
  }

  const handleBack = () => {
    navigate(-1)
  }

  if (!isAuthenticated || !user?.isOnboarded) {
    return null
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md">
        {/* Back button */}
        <button
          onClick={handleBack}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {/* Error display */}
        {error && (
          <div className="mb-6 flex items-start gap-3 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-semibold">Create a new workspace</h1>
            <p className="mt-2 text-muted-foreground">
              Workspaces help you organize your plans and projects.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Workspace name</label>
              <Input
                placeholder="e.g., My Startup, Personal Projects"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && workspaceName.trim()) {
                    handleCreate()
                  }
                }}
                autoFocus
                className="h-11"
              />
              <p className="text-xs text-muted-foreground">
                This is where your plans and projects will live.
              </p>
            </div>
          </div>

          <Button
            onClick={handleCreate}
            disabled={!workspaceName.trim() || isLoading}
            className="w-full h-11"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                Create workspace
                <Sparkles className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
