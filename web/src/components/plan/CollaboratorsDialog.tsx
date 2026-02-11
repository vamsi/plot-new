// =============================================================================
// COLLABORATORS DIALOG
// Manage plan collaborators - invite by email, change roles, remove
// =============================================================================

import { useState, useEffect } from 'react'
import { UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { usePlanStore } from '@/stores/plan-store'
import type { PlanCollaborator } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface CollaboratorsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planId: string
  planName: string
  createdById?: string
}

// =============================================================================
// COMPONENT
// =============================================================================

export function CollaboratorsDialog({
  open,
  onOpenChange,
  planId,
  planName,
}: CollaboratorsDialogProps) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'editor' | 'viewer'>('editor')
  const [isAdding, setIsAdding] = useState(false)

  const {
    collaborators,
    collaboratorsLoading,
    fetchCollaborators,
    addCollaborator,
    updateCollaborator,
    removeCollaborator,
  } = usePlanStore()

  // Fetch collaborators when dialog opens
  useEffect(() => {
    if (open) {
      fetchCollaborators(planId)
    }
  }, [open, planId, fetchCollaborators])

  const handleAdd = async () => {
    const trimmedEmail = email.trim()
    if (!trimmedEmail) return

    setIsAdding(true)
    try {
      await addCollaborator(planId, trimmedEmail, role)
      setEmail('')
      toast.success('Collaborator added')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add collaborator')
    } finally {
      setIsAdding(false)
    }
  }

  const handleRoleChange = async (collaborator: PlanCollaborator, newRole: string) => {
    const success = await updateCollaborator(planId, collaborator.id, newRole)
    if (success) {
      toast.success('Role updated')
    } else {
      toast.error('Failed to update role')
    }
  }

  const handleRemove = async (collaborator: PlanCollaborator) => {
    const success = await removeCollaborator(planId, collaborator.id)
    if (success) {
      toast.success('Collaborator removed')
    } else {
      toast.error('Failed to remove collaborator')
    }
  }

  const getInitials = (name?: string, email?: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    }
    return (email || '?')[0].toUpperCase()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Collaborators</DialogTitle>
          <DialogDescription>
            Invite people to collaborate on "{planName}"
          </DialogDescription>
        </DialogHeader>

        {/* Add Form */}
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
              placeholder="Email address"
              className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}
              className="px-2 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <Button onClick={handleAdd} disabled={isAdding || !email.trim()} size="sm" className="gap-1.5">
              <UserPlus className="w-4 h-4" />
              Invite
            </Button>
          </div>
        </div>

        {/* Collaborators List */}
        <div className="space-y-1 mt-4">
          {collaboratorsLoading ? (
            <div className="flex items-center justify-center py-6">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {collaborators.length === 0 && (
                <div className="text-center py-6 text-sm text-muted-foreground">
                  No collaborators yet. Invite someone above.
                </div>
              )}
              {collaborators.map((collab) => (
                <div
                  key={collab.id}
                  className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-muted/50 transition-colors"
                >
                  {/* Avatar */}
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    {collab.user?.avatar_url ? (
                      <img
                        src={collab.user.avatar_url}
                        alt=""
                        className="w-8 h-8 rounded-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-medium text-primary">
                        {getInitials(collab.user?.full_name, collab.email)}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-foreground truncate flex items-center gap-2">
                      {collab.user?.full_name || collab.email}
                      {collab.is_pending && (
                        <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                          Pending
                        </span>
                      )}
                    </div>
                    {collab.user?.full_name && (
                      <div className="text-xs text-muted-foreground truncate">
                        {collab.email}
                      </div>
                    )}
                  </div>

                  {/* Role dropdown */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="px-2 py-1 text-xs rounded border border-border hover:bg-accent transition-colors capitalize">
                        {collab.role}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleRoleChange(collab, 'editor')}>
                        Editor
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleRoleChange(collab, 'viewer')}>
                        Viewer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Remove */}
                  <button
                    onClick={() => handleRemove(collab)}
                    className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    aria-label="Remove collaborator"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
