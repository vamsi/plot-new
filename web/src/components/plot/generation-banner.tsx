// =============================================================================
// GENERATION BANNER
// Compact progress banner shown in PlotPage when artifact generation is active.
// Uses the generation store (polling-based) so it works even after navigation.
// =============================================================================

import { useState } from 'react'
import { Progress } from '@/components/ui/progress'
import { useGenerationStore } from '@/stores/generation-store'
import { useAuthStore } from '@/stores/auth-store'
import { SparkIcon } from '@/components/icons'
import { toast } from 'sonner'

interface GenerationBannerProps {
  plotId: string
}

export function GenerationBanner({ plotId }: GenerationBannerProps) {
  const jobs = useGenerationStore(s => s.jobs)
  const cancelJob = useGenerationStore(s => s.cancelJob)
  const currentUserId = useAuthStore(s => s.user?.id)
  const [cancelling, setCancelling] = useState<string | null>(null)

  const activeJob = jobs.find(j =>
    j.plot_id === plotId &&
    (j.status === 'pending' || j.status === 'running')
  )

  if (!activeJob) return null

  const done = activeJob.completed_artifacts + activeJob.failed_artifacts
  const progress = activeJob.total_artifacts > 0
    ? Math.round((done / activeJob.total_artifacts) * 100)
    : 0

  const isCancelling = activeJob.cancel_requested || cancelling === activeJob.id
  const isOwnJob = !activeJob.created_by_id || activeJob.created_by_id === currentUserId

  const handleCancel = async () => {
    setCancelling(activeJob.id)
    const ok = await cancelJob(activeJob.id)
    if (!ok) toast.error('Failed to cancel generation')
    setCancelling(null)
  }

  return (
    <div className="flex items-center gap-3 px-4 py-2 border-b border-border bg-primary/5 flex-shrink-0">
      <SparkIcon size={13} className="text-primary flex-shrink-0" />
      <span className="text-xs font-medium text-foreground whitespace-nowrap">
        Generating artifacts
      </span>
      <div className="flex-1 max-w-64">
        <Progress value={progress} className="h-1" />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
        {done} / {activeJob.total_artifacts}
      </span>
      {activeJob.failed_artifacts > 0 && (
        <span className="text-[10px] text-destructive whitespace-nowrap">
          {activeJob.failed_artifacts} failed
        </span>
      )}
      {isOwnJob && (
        isCancelling ? (
          <span className="text-[10px] text-muted-foreground italic whitespace-nowrap">Cancelling...</span>
        ) : (
          <button
            onClick={handleCancel}
            className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
        )
      )}
    </div>
  )
}
