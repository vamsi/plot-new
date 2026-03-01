// =============================================================================
// GENERATE ARTIFACTS DIALOG
// Confirmation dialog before batch artifact generation
// =============================================================================

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SparkIcon } from '@/components/icons'

interface GenerateArtifactsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerate: () => void
}

export function GenerateArtifactsDialog({ open, onOpenChange, onGenerate }: GenerateArtifactsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SparkIcon size={16} className="text-primary" />
            Generate Artifacts
          </DialogTitle>
          <DialogDescription>
            Generate all suggested artifacts for tasks in this plot. Tasks will be marked as done when their artifacts are complete.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <button
            onClick={() => onOpenChange(false)}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-md text-sm font-medium border border-border text-foreground hover:bg-muted/60 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onGenerate()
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
