// =============================================================================
// ARTIFACT PROGRESS BANNER
// Inline progress banner for batch artifact generation
// Renders inside the agent sidecar (not floating)
// =============================================================================

import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '@/lib/api'
import { SparkIcon, CheckIcon, XIcon } from '@/components/icons'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { BatchArtifactEvent } from '@/types'

interface CompletedItem {
  taskTitle: string
  artifactTitle: string
  type: string
  typeLabel?: string
  typeColor?: string
  failed?: boolean
}

interface ArtifactProgressProps {
  plotId: string
  jobId?: string | null
  onClose: () => void
  onComplete?: () => void
}

export function ArtifactProgress({ plotId, jobId, onClose, onComplete }: ArtifactProgressProps) {
  const [status, setStatus] = useState<'starting' | 'generating' | 'complete' | 'cancelled' | 'error'>('starting')
  const [current, setCurrent] = useState(0)
  const [total, setTotal] = useState(0)
  const [currentItem, setCurrentItem] = useState<{ taskTitle: string; artifactTitle: string } | null>(null)
  const [completedItems, setCompletedItems] = useState<CompletedItem[]>([])
  const [totalGenerated, setTotalGenerated] = useState(0)
  const [totalFailed, setTotalFailed] = useState(0)
  const [totalCancelled, setTotalCancelled] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const streamingRef = useRef(false)
  const doneRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const handleEvent = useCallback((event: BatchArtifactEvent) => {
    if (doneRef.current) return

    switch (event.type) {
      case 'started':
        setStatus('generating')
        setTotal(event.data?.total || 0)
        break

      case 'progress':
        setCurrent(event.data?.current || 0)
        setTotal(event.data?.total || 0)
        setCurrentItem({
          taskTitle: event.data?.task_title || '',
          artifactTitle: event.data?.artifact_title || '',
        })
        break

      case 'artifact_complete':
        setCompletedItems(prev => [...prev, {
          taskTitle: event.data?.task_title || '',
          artifactTitle: event.data?.artifact_title || '',
          type: event.data?.artifact_type || '',
          typeLabel: event.data?.type_label,
          typeColor: event.data?.type_color,
        }])
        break

      case 'artifact_failed':
        setCompletedItems(prev => [...prev, {
          taskTitle: event.data?.task_title || '',
          artifactTitle: event.data?.artifact_title || '',
          type: event.data?.artifact_type || '',
          failed: true,
        }])
        break

      case 'complete':
        doneRef.current = true
        setStatus('complete')
        setTotalGenerated(event.data?.total_generated || 0)
        setTotalFailed(event.data?.total_failed || 0)
        onCompleteRef.current?.()
        break

      case 'cancelled':
        doneRef.current = true
        setStatus('cancelled')
        setTotalGenerated(event.data?.total_generated || 0)
        setTotalFailed(event.data?.total_failed || 0)
        setTotalCancelled(event.data?.total_cancelled || 0)
        onCompleteRef.current?.()
        break

      case 'error':
        doneRef.current = true
        setStatus('error')
        setErrorMessage(event.message || event.data?.message || 'Generation failed')
        break
    }
  }, [])

  const handleEventRef = useRef(handleEvent)
  handleEventRef.current = handleEvent

  useEffect(() => {
    if (streamingRef.current) return
    streamingRef.current = true

    api.streamBatchArtifacts(plotId, (event) => {
      handleEventRef.current(event)
    }).catch((err) => {
      setStatus('error')
      setErrorMessage(err.message || 'Failed to connect to stream')
    })
  }, [plotId])

  const handleCancel = async () => {
    if (!jobId || cancelling) return
    setCancelling(true)
    try {
      await api.cancelGenerationJob(jobId)
    } catch {
      setCancelling(false)
      toast.error('Failed to cancel generation')
    }
  }

  const progressPct = total > 0 ? Math.round((current / total) * 100) : 0

  return (
    <div className="border-b border-border bg-card/50">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <SparkIcon size={13} className="text-primary" />
          {status === 'complete'
            ? 'Generation Complete'
            : status === 'cancelled'
              ? 'Generation Cancelled'
              : status === 'error'
                ? 'Generation Failed'
                : 'Generating Artifacts'}
        </div>
        <div className="flex items-center gap-1">
          {status === 'generating' && jobId && !cancelling && (
            <button
              onClick={handleCancel}
              className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              Cancel
            </button>
          )}
          {cancelling && (
            <span className="text-[10px] text-muted-foreground italic">Cancelling...</span>
          )}
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors p-0.5 rounded hover:bg-muted/50"
          >
            <XIcon size={12} />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      {status === 'generating' && (
        <div className="px-3 pb-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] text-muted-foreground">
              {current} of {total}
            </span>
            <span className="text-[11px] text-muted-foreground font-mono">{progressPct}%</span>
          </div>
          <Progress value={progressPct} className="h-1" />
        </div>
      )}

      {/* Current item */}
      {status === 'generating' && currentItem && (
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2">
            <div className="h-2.5 w-2.5 rounded-full border-[1.5px] border-primary border-t-transparent animate-spin flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-foreground truncate">{currentItem.artifactTitle}</p>
              <p className="text-[10px] text-muted-foreground truncate">for {currentItem.taskTitle}</p>
            </div>
          </div>
        </div>
      )}

      {/* Completed items (scrollable, max 4 visible) */}
      {completedItems.length > 0 && (
        <div className="max-h-28 overflow-y-auto">
          <div className="px-3 pb-1.5 space-y-0.5">
            {completedItems.slice().reverse().map((item, i) => (
              <div key={i} className="flex items-center gap-1.5 py-0.5">
                {item.failed ? (
                  <XIcon size={10} className="text-destructive flex-shrink-0" />
                ) : (
                  <CheckIcon size={10} className="text-emerald-500 flex-shrink-0" />
                )}
                <span className={cn(
                  'text-[11px] truncate',
                  item.failed ? 'text-destructive' : 'text-muted-foreground',
                )}>
                  {item.artifactTitle}
                </span>
                {item.typeLabel && !item.failed && (
                  <span
                    className="text-[9px] px-1 py-0.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: `${item.typeColor}20`, color: item.typeColor }}
                  >
                    {item.typeLabel}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Starting state */}
      {status === 'starting' && (
        <div className="px-3 pb-2 flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full border-[1.5px] border-primary border-t-transparent animate-spin" />
          <span className="text-[11px] text-muted-foreground">Starting generation...</span>
        </div>
      )}

      {/* Complete state */}
      {status === 'complete' && (
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2">
            <CheckIcon size={12} className="text-emerald-500" />
            <span className="text-xs text-foreground">
              {totalGenerated} artifact{totalGenerated !== 1 ? 's' : ''} generated
            </span>
          </div>
          {totalFailed > 0 && (
            <p className="text-[11px] text-destructive mt-0.5 ml-5">
              {totalFailed} failed
            </p>
          )}
        </div>
      )}

      {/* Cancelled state */}
      {status === 'cancelled' && (
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2">
            <CheckIcon size={12} className="text-muted-foreground" />
            <span className="text-xs text-foreground">
              Generation cancelled
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5 ml-5">
            {totalGenerated} completed, {totalCancelled} cancelled
            {totalFailed > 0 && `, ${totalFailed} failed`}
          </p>
        </div>
      )}

      {/* Error state */}
      {status === 'error' && (
        <div className="px-3 pb-2">
          <p className="text-[11px] text-destructive">{errorMessage}</p>
        </div>
      )}
    </div>
  )
}
