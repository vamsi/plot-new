// =============================================================================
// TRASH DRAWER
// Shows trashed tasks for a plot with restore and permanent delete actions
// =============================================================================

import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Undo2, Trash2, Archive } from 'lucide-react'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { cn } from '@/lib/utils'

interface TrashDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)

  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`

  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`

  return date.toLocaleDateString()
}

export function TrashDrawer({ open, onOpenChange, plotId }: TrashDrawerProps) {
  const trashedTasks = useActivePlotStore((s) => s.trashedTasks)
  const fetchTrashedTasks = useActivePlotStore((s) => s.fetchTrashedTasks)
  const restoreTask = useActivePlotStore((s) => s.restoreTask)
  const permanentlyDeleteTask = useActivePlotStore((s) => s.permanentlyDeleteTask)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  useEffect(() => {
    if (open && plotId) {
      fetchTrashedTasks(plotId)
    }
  }, [open, plotId, fetchTrashedTasks])

  const handleRestore = async (taskId: string) => {
    setLoadingId(taskId)
    await restoreTask(taskId)
    setLoadingId(null)
  }

  const handlePermanentDelete = async (taskId: string) => {
    setLoadingId(taskId)
    await permanentlyDeleteTask(taskId)
    setLoadingId(null)
    setConfirmDeleteId(null)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Archive className="size-4 text-muted-foreground" />
            Archive
            {trashedTasks.length > 0 && (
              <Badge variant="muted" className="ml-1">{trashedTasks.length}</Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[400px] overflow-y-auto -mx-1">
          {trashedTasks.length === 0 ? (
            <div className="py-8 text-center">
              <Archive className="size-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No archived tasks</p>
            </div>
          ) : (
            <div className="space-y-1 px-1">
              {trashedTasks.map((task) => (
                <div
                  key={task.id}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent',
                    'hover:bg-muted/50 transition-colors group',
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
                    {task.trashed_at && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Trashed {formatRelativeTime(task.trashed_at)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    {confirmDeleteId === task.id ? (
                      <>
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={loadingId === task.id}
                          onClick={() => handlePermanentDelete(task.id)}
                        >
                          {loadingId === task.id ? 'Deleting...' : 'Confirm'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="opacity-0 group-hover:opacity-100 transition-opacity"
                          disabled={loadingId === task.id}
                          onClick={() => handleRestore(task.id)}
                          aria-label="Restore task"
                        >
                          <Undo2 className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="opacity-0 group-hover:opacity-100 transition-opacity text-destructive hover:text-destructive"
                          disabled={loadingId === task.id}
                          onClick={() => setConfirmDeleteId(task.id)}
                          aria-label="Permanently delete"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
