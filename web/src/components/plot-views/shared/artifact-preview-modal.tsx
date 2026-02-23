// =============================================================================
// ARTIFACT PREVIEW MODAL
// Lightweight dialog that fetches and displays artifacts for a task
// =============================================================================

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ArtifactGrid } from '@/components/task-detail/artifact-grid'
import { api } from '@/lib/api'
import { Paperclip } from 'lucide-react'
import type { Artifact } from '@/types'

interface ArtifactPreviewModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskId: string
  taskTitle: string
}

export function ArtifactPreviewModal({ open, onOpenChange, taskId, taskTitle }: ArtifactPreviewModalProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!open || !taskId) return
    setIsLoading(true)
    api.getArtifacts(taskId)
      .then(setArtifacts)
      .catch(() => setArtifacts([]))
      .finally(() => setIsLoading(false))
  }, [open, taskId])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-muted-foreground" />
            <span className="truncate">{taskTitle}</span>
          </DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : artifacts.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground text-sm">
            No artifacts found
          </div>
        ) : (
          <ArtifactGrid artifacts={artifacts} taskId={taskId} />
        )}
      </DialogContent>
    </Dialog>
  )
}
