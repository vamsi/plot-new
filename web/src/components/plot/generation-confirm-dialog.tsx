// =============================================================================
// GENERATION CONFIRM DIALOG
// Small dialog shown before generating an individual artifact from a hint tile.
// Asks the user whether to update the task status after generation.
// =============================================================================

import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SparkIcon } from '@/components/icons'
import { PostStatusPicker } from './post-status-picker'
import type { PostGenStatus } from './post-status-picker'

export type { PostGenStatus }

interface GenerationConfirmDialogProps {
  open: boolean
  artifactTitle?: string
  onConfirm: (postStatus: PostGenStatus) => void
  onCancel: () => void
}

export function GenerationConfirmDialog({
  open,
  artifactTitle,
  onConfirm,
  onCancel,
}: GenerationConfirmDialogProps) {
  const [postStatus, setPostStatus] = useState<PostGenStatus>('review')

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel() }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <SparkIcon size={14} className="text-primary" />
            Generate Artifact
          </DialogTitle>
          {artifactTitle && (
            <DialogDescription className="truncate">
              {artifactTitle}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="py-1">
          <p className="text-sm font-medium text-foreground mb-2.5">
            After generation, move task to:
          </p>
          <PostStatusPicker value={postStatus} onChange={setPostStatus} compact />
        </div>

        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <button
            onClick={onCancel}
            className="flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-sm font-medium border border-border text-foreground hover:bg-muted/60 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(postStatus)}
            className="flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Generate
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
