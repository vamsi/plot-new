// =============================================================================
// RUN VIEW — Full-width run progress + review UI
// Organized by status sections: Review > In Progress > Queued > Failed > Done
// =============================================================================

import { useState, useMemo, useCallback, lazy, Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useRunStore } from '@/stores/run-store'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { api } from '@/lib/api'
import type { RunStep, Artifact } from '@/types'
import {
  Loader2,
  Check,
  X,
  Clock,
  AlertTriangle,
  RotateCcw,
  CheckCheck,
  Play,
  Square,
  SkipForward,
  Eye,
  ChevronRight,
  ArrowLeft,
  Ban,
} from 'lucide-react'

const ArtifactEditorModal = lazy(() =>
  import('@/components/artifacts').then(m => ({ default: m.ArtifactEditorModal }))
)

// =============================================================================
// STEP STATUS ICON
// =============================================================================

function StepStatusIcon({ step }: { step: RunStep }) {
  if (step.status === 'running') return <Loader2 className="size-4 animate-spin text-blue-500" />
  if (step.status === 'completed' && step.review_status === 'approved') return <Check className="size-4 text-green-500" />
  if (step.status === 'completed' && step.review_status === 'pending_review') return <Clock className="size-4 text-amber-500" />
  if (step.status === 'completed' && step.review_status === 'rejected') return <RotateCcw className="size-4 text-orange-500" />
  if (step.status === 'failed') return <AlertTriangle className="size-4 text-red-500" />
  if (step.status === 'cancelled') return <Ban className="size-4 text-muted-foreground" />
  return <Clock className="size-4 text-muted-foreground" />
}

// =============================================================================
// STEP CARD
// =============================================================================

function StepCard({
  step,
  taskTitle,
  onPreview,
}: {
  step: RunStep
  taskTitle: string
  onPreview: (id: string) => void
}) {
  const [feedback, setFeedback] = useState('')
  const [showFeedback, setShowFeedback] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const { approveStep, rejectStep, retryStep } = useRunStore()

  const handleApprove = async () => {
    setActionLoading(true)
    try { await approveStep(step.id) } finally { setActionLoading(false) }
  }

  const handleReject = async () => {
    if (!feedback.trim()) return
    setActionLoading(true)
    try {
      await rejectStep(step.id, feedback)
      setFeedback('')
      setShowFeedback(false)
    } finally { setActionLoading(false) }
  }

  const handleRetry = async () => {
    setActionLoading(true)
    try { await retryStep(step.id) } finally { setActionLoading(false) }
  }

  const depsCount = (step.depends_on_step_ids || []).length

  return (
    <div className="p-3 rounded-lg border bg-card">
      <div className="flex items-center gap-2.5">
        <StepStatusIcon step={step} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{step.artifact_title}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-xs text-muted-foreground truncate">{taskTitle}</span>
            {step.attempt_number > 1 && (
              <Badge variant="outline" className="text-[9px] px-1 py-0 shrink-0">
                Attempt #{step.attempt_number}
              </Badge>
            )}
          </div>
        </div>
        <Badge variant="secondary" className="text-[10px] shrink-0">
          {step.artifact_type}
        </Badge>
        {step.artifact_id && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onPreview(step.artifact_id!)}
            className="shrink-0"
          >
            <Eye className="size-3.5" />
          </Button>
        )}
      </div>

      {/* Dependency info for queued steps */}
      {step.status === 'pending' && depsCount > 0 && (
        <p className="text-[11px] text-muted-foreground mt-1.5 ml-[26px]">
          Waiting on {depsCount} {depsCount === 1 ? 'step' : 'steps'}
        </p>
      )}

      {/* Review actions */}
      {step.review_status === 'pending_review' && (
        <div className="mt-2.5 ml-[26px] flex items-center gap-1.5">
          {step.artifact_id && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5"
              onClick={() => onPreview(step.artifact_id!)}
            >
              <Eye className="size-3" />
              Preview
            </Button>
          )}
          <Button
            size="sm"
            className="h-7 text-xs gap-1.5"
            onClick={handleApprove}
            disabled={actionLoading}
          >
            {actionLoading ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5"
            onClick={() => setShowFeedback(!showFeedback)}
            disabled={actionLoading}
          >
            <X className="size-3" />
            Reject
          </Button>
        </div>
      )}

      {/* Rejection feedback */}
      {showFeedback && (
        <div className="mt-2 ml-[26px] space-y-1.5">
          <textarea
            className="w-full text-xs p-2 border rounded-md resize-none bg-background"
            rows={2}
            placeholder="What should be changed?"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
          <Button
            size="sm"
            className="h-7 text-xs"
            onClick={handleReject}
            disabled={!feedback.trim() || actionLoading}
          >
            {actionLoading ? <Loader2 className="size-3 animate-spin mr-1" /> : null}
            Submit Feedback
          </Button>
        </div>
      )}

      {/* Failed error + retry */}
      {step.status === 'failed' && (
        <div className="mt-2 ml-[26px]">
          <p className="text-xs text-red-500 mb-1.5">{step.error}</p>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5"
            onClick={handleRetry}
            disabled={actionLoading}
          >
            {actionLoading ? <Loader2 className="size-3 animate-spin" /> : <RotateCcw className="size-3" />}
            Retry
          </Button>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// COLLAPSIBLE SECTION
// =============================================================================

function RunSection({
  title,
  count,
  variant = 'default',
  defaultOpen = true,
  children,
}: {
  title: string
  count: number
  variant?: 'default' | 'warning' | 'success' | 'danger'
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  if (count === 0) return null

  const variantColors = {
    default: 'text-muted-foreground',
    warning: 'text-amber-600',
    success: 'text-green-600',
    danger: 'text-red-500',
  }

  const badgeVariants: Record<string, 'secondary' | 'destructive' | 'outline'> = {
    default: 'secondary',
    warning: 'secondary',
    success: 'secondary',
    danger: 'destructive',
  }

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-4 md:px-6 py-2.5 text-xs font-semibold uppercase tracking-wider hover:bg-muted/50 transition-colors"
      >
        <ChevronRight className={cn('size-3.5 transition-transform duration-200', open && 'rotate-90')} />
        <span className={variantColors[variant]}>{title}</span>
        <Badge variant={badgeVariants[variant]} className="text-[10px] ml-auto">
          {count}
        </Badge>
      </button>
      {open && (
        <div className="px-4 md:px-6 pb-3 space-y-2">
          {children}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// MAIN RUN VIEW
// =============================================================================

export interface RunViewProps {
  onBack: () => void
}

export function RunView({ onBack }: RunViewProps) {
  const {
    currentRun,
    isLoading,
    isStreaming,
    error,
    startRun,
    cancelRun,
    approveAll,
    toggleAutoApprove,
  } = useRunStore()

  const [previewArtifact, setPreviewArtifact] = useState<Artifact | null>(null)

  const handlePreview = useCallback(async (artifactId: string) => {
    try {
      const artifact = await api.getArtifact(artifactId)
      setPreviewArtifact(artifact)
    } catch { /* ignore */ }
  }, [])

  // Look up task titles from active plot store
  const storeTasks = useActivePlotStore(s => s.tasks)
  const taskTitleMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of storeTasks) map.set(t.id, t.title)
    return map
  }, [storeTasks])

  const steps = currentRun?.steps || []

  // Organize steps into sections by status
  const sections = useMemo(() => {
    const needsReview: RunStep[] = []
    const inProgress: RunStep[] = []
    const queued: RunStep[] = []
    const completed: RunStep[] = []
    const failed: RunStep[] = []
    const cancelled: RunStep[] = []

    for (const step of steps) {
      if (step.review_status === 'pending_review') {
        needsReview.push(step)
      } else if (step.status === 'running') {
        inProgress.push(step)
      } else if (step.status === 'pending') {
        queued.push(step)
      } else if (step.status === 'completed') {
        completed.push(step)
      } else if (step.status === 'failed') {
        failed.push(step)
      } else if (step.status === 'cancelled') {
        cancelled.push(step)
      }
    }

    return { needsReview, inProgress, queued, completed, failed, cancelled }
  }, [steps])

  const skippedCount = (currentRun?.run_plan as Record<string, unknown>)?.skipped_already_generated as number | undefined

  // Loading state — shown while the run is being planned
  if (!currentRun) {
    return (
      <div className="flex flex-col h-full bg-background">
        <div className="border-b border-border px-4 md:px-6 py-4 flex items-center gap-3">
          <Button variant="ghost" size="icon-sm" onClick={onBack}>
            <ArrowLeft className="size-4" />
          </Button>
          <h2 className="text-base font-semibold flex-1">Run</h2>
        </div>
        <div className="flex-1 flex items-center justify-center">
          {isLoading ? (
            <div className="text-center space-y-3">
              <Loader2 className="size-6 animate-spin mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Planning run...</p>
            </div>
          ) : error ? (
            <div className="text-center space-y-2 px-6">
              <AlertTriangle className="size-6 mx-auto text-red-500" />
              <p className="text-sm text-red-600">{error}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active run</p>
          )}
        </div>
      </div>
    )
  }

  const total = currentRun.total_steps
  const progress = total > 0
    ? Math.round((sections.completed.length / total) * 100)
    : 0

  const statusLabel: Record<string, string> = {
    pending: 'Ready',
    planning: 'Planning',
    running: 'Running',
    paused: 'Awaiting Review',
    completed: 'Completed',
    cancelled: 'Cancelled',
    failed: 'Failed',
  }

  const statusColor: Record<string, string> = {
    pending: 'bg-muted text-muted-foreground',
    planning: 'bg-blue-500/10 text-blue-600',
    running: 'bg-blue-500/10 text-blue-600',
    paused: 'bg-amber-500/10 text-amber-600',
    completed: 'bg-green-500/10 text-green-600',
    cancelled: 'bg-muted text-muted-foreground',
    failed: 'bg-red-500/10 text-red-600',
  }

  const isActive = ['running', 'paused', 'pending'].includes(currentRun.status)

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="border-b border-border">
        <div className="px-4 md:px-6 py-4 space-y-3">
          {/* Top row */}
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon-sm" onClick={onBack}>
              <ArrowLeft className="size-4" />
            </Button>
            <h2 className="text-base font-semibold flex-1">Run</h2>
            <Badge className={cn('text-xs px-2.5 py-0.5', statusColor[currentRun.status])}>
              {isStreaming && <Loader2 className="size-3 animate-spin mr-1.5" />}
              {statusLabel[currentRun.status] || currentRun.status}
            </Badge>
          </div>

          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500 ease-out',
                  currentRun.status === 'failed' ? 'bg-red-500' : 'bg-green-500'
                )}
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Summary stats */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {sections.inProgress.length + sections.queued.length > 0 && (
                <span className="font-medium text-foreground">
                  {sections.inProgress.length + sections.queued.length} remaining
                </span>
              )}
              {sections.completed.length > 0 && (
                <span className="text-green-600">{sections.completed.length} done</span>
              )}
              {sections.needsReview.length > 0 && (
                <span className="text-amber-600">{sections.needsReview.length} to review</span>
              )}
              {sections.failed.length > 0 && (
                <span className="text-red-500">{sections.failed.length} failed</span>
              )}
              {sections.cancelled.length > 0 && (
                <span>{sections.cancelled.length} cancelled</span>
              )}
              {(skippedCount ?? 0) > 0 && (
                <span className="flex items-center gap-1">
                  <SkipForward className="size-3" />
                  {skippedCount} skipped
                </span>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {currentRun.status === 'pending' && (
              <Button size="sm" className="gap-1.5" onClick={() => startRun(currentRun.id)}>
                <Play className="size-3.5" />
                Start Run{total > 0 && ` (${total} artifacts)`}
              </Button>
            )}
            {(currentRun.status === 'running' || currentRun.status === 'paused') && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => cancelRun(currentRun.id)}>
                <Square className="size-3.5" />
                Cancel
              </Button>
            )}
            {sections.needsReview.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => approveAll(currentRun.id)}
              >
                <CheckCheck className="size-3.5" />
                Approve All ({sections.needsReview.length})
              </Button>
            )}
            {isActive && (
              <div className="flex items-center gap-2 ml-auto">
                <label htmlFor="auto-approve" className="text-xs text-muted-foreground cursor-pointer select-none">
                  Auto-approve
                </label>
                <Switch
                  id="auto-approve"
                  checked={currentRun.auto_approve}
                  onCheckedChange={() => toggleAutoApprove(currentRun.id)}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Step sections */}
      <div className="flex-1 overflow-y-auto">
        <RunSection title="Needs Review" count={sections.needsReview.length} variant="warning">
          {sections.needsReview.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        <RunSection title="In Progress" count={sections.inProgress.length}>
          {sections.inProgress.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        <RunSection title="Queued" count={sections.queued.length} defaultOpen={sections.needsReview.length === 0 && sections.inProgress.length === 0}>
          {sections.queued.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        <RunSection title="Failed" count={sections.failed.length} variant="danger">
          {sections.failed.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        <RunSection title="Cancelled" count={sections.cancelled.length} defaultOpen={false}>
          {sections.cancelled.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        <RunSection title="Completed" count={sections.completed.length} variant="success" defaultOpen={false}>
          {sections.completed.map(step => (
            <StepCard
              key={step.id}
              step={step}
              taskTitle={taskTitleMap.get(step.task_id) || 'Unknown task'}
              onPreview={handlePreview}
            />
          ))}
        </RunSection>

        {/* Empty state */}
        {steps.length === 0 && (
          <div className="p-8 text-center">
            <p className="text-sm text-muted-foreground">
              {total === 0 && (skippedCount ?? 0) > 0
                ? `All ${skippedCount} artifacts already generated. Nothing to do.`
                : 'No steps planned yet.'}
            </p>
          </div>
        )}
      </div>

      {/* Error footer */}
      {currentRun.error && (
        <div className="p-4 border-t border-border bg-red-50 dark:bg-red-950/20">
          <p className="text-sm text-red-600">{currentRun.error}</p>
        </div>
      )}

      {/* Artifact Preview Modal */}
      <Suspense fallback={null}>
        {previewArtifact && (
          <ArtifactEditorModal
            artifact={previewArtifact}
            open={!!previewArtifact}
            onClose={() => setPreviewArtifact(null)}
          />
        )}
      </Suspense>
    </div>
  )
}
