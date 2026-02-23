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
  onGenerate: (markDone: boolean) => void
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
            Would you like to generate artifacts and mark these tasks as done, or just generate the artifacts?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <button
            onClick={() => {
              onGenerate(false)
              onOpenChange(false)
            }}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-md text-sm font-medium border border-border text-foreground hover:bg-muted/60 transition-colors"
          >
            Just Generate
          </button>
          <button
            onClick={() => {
              onGenerate(true)
              onOpenChange(false)
            }}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Generate &amp; Mark Done
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
