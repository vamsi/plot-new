// =============================================================================
// GENERATE ARTIFACTS DIALOG
// Confirmation dialog before batch artifact generation.
// Includes task status selection for post-generation.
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

interface GenerateArtifactsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerate: (postStatus: PostGenStatus) => void
}

export function GenerateArtifactsDialog({ open, onOpenChange, onGenerate }: GenerateArtifactsDialogProps) {
  const [postStatus, setPostStatus] = useState<PostGenStatus>('review')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SparkIcon size={16} className="text-primary" />
            Generate Artifacts
          </DialogTitle>
          <DialogDescription>
            Generate all suggested artifacts for tasks in this plot.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <p className="text-sm font-medium text-foreground mb-3">
            After generation, move tasks to:
          </p>
          <PostStatusPicker value={postStatus} onChange={setPostStatus} />
        </div>

        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <button
            onClick={() => onOpenChange(false)}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-md text-sm font-medium border border-border text-foreground hover:bg-muted/60 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onGenerate(postStatus)
              onOpenChange(false)
            }}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Generate
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
