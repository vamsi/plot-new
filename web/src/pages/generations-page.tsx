import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { useGenerationStore } from '@/stores/generation-store'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Progress } from '@/components/ui/progress'
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Ban,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Sparkles,
} from 'lucide-react'
import type { GenerationJob, GenerationJobDetail } from '@/types'

function statusIcon(status: string) {
  switch (status) {
    case 'running':
    case 'pending':
    case 'generating':
      return <Loader2 className="w-4 h-4 text-primary animate-spin" />
    case 'completed':
      return <CheckCircle2 className="w-4 h-4 text-emerald-500" />
    case 'failed':
      return <XCircle className="w-4 h-4 text-destructive" />
    case 'cancelled':
      return <Ban className="w-4 h-4 text-muted-foreground" />
    default:
      return null
  }
}

function statusLabel(status: string) {
  switch (status) {
    case 'running': return 'Running'
    case 'pending': return 'Pending'
    case 'completed': return 'Completed'
    case 'failed': return 'Failed'
    case 'cancelled': return 'Cancelled'
    default: return status
  }
}

function timeAgo(dateStr?: string): string {
  if (!dateStr) return ''
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function JobRow({ job }: { job: GenerationJob }) {
  const navigate = useNavigate()
  const cancelJob = useGenerationStore(s => s.cancelJob)
  const retryJob = useGenerationStore(s => s.retryJob)
  const [expanded, setExpanded] = useState(false)
  const [detail, setDetail] = useState<GenerationJobDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const isActive = job.status === 'pending' || job.status === 'running'
  const progress = job.total_artifacts > 0
    ? Math.round(((job.completed_artifacts + job.failed_artifacts) / job.total_artifacts) * 100)
    : 0

  const handleExpand = async () => {
    const next = !expanded
    setExpanded(next)
    if (next && !detail) {
      setLoadingDetail(true)
      try {
        const d = await api.getGenerationJob(job.id)
        setDetail(d)
      } catch { /* ignore */ }
      setLoadingDetail(false)
    }
  }

  const handleCancel = async (e: React.MouseEvent) => {
    e.stopPropagation()
    await cancelJob(job.id)
  }

  const handleRetry = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setRetrying(true)
    await retryJob(job.id)
    setRetrying(false)
  }

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={handleExpand}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
      >
        {statusIcon(job.status)}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-foreground truncate">
              {job.plot_name || 'Untitled Plot'}
            </span>
            <span className={cn(
              'text-[10px] px-1.5 py-0.5 rounded-full font-medium uppercase tracking-wide',
              isActive ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
            )}>
              {statusLabel(job.status)}
            </span>
          </div>

          <div className="flex items-center gap-3 mt-1">
            {isActive && !job.cancel_requested && (
              <Progress value={progress} className="h-1 flex-1 max-w-48" />
            )}
            <span className="text-xs text-muted-foreground">
              {job.completed_artifacts}/{job.total_artifacts}
              {job.failed_artifacts > 0 && (
                <span className="text-destructive ml-1">({job.failed_artifacts} failed)</span>
              )}
            </span>
            {!isActive && (
              <span className="text-xs text-muted-foreground">
                {timeAgo(job.finished_at || job.created_at)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isActive && !job.cancel_requested && (
            <button
              onClick={handleCancel}
              className="text-xs px-2.5 py-1 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              Cancel
            </button>
          )}
          {isActive && job.cancel_requested && (
            <span className="text-xs text-muted-foreground italic">Cancelling...</span>
          )}
          {!isActive && job.failed_artifacts > 0 && (
            <button
              onClick={handleRetry}
              disabled={retrying}
              className="text-xs px-2.5 py-1 rounded-md border border-border text-destructive hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              {retrying ? 'Retrying...' : `Retry ${job.failed_artifacts} failed`}
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation()
              navigate(`/plots/${job.plot_id}`)
            }}
            className="text-muted-foreground hover:text-foreground transition-colors p-1"
            title="Go to plot"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-3 border-t border-border bg-muted/20">
          {loadingDetail ? (
            <div className="py-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-3 h-3 animate-spin" />
              Loading details...
            </div>
          ) : detail ? (
            <div className="py-3 space-y-2">
              <div className="flex gap-4 text-xs text-muted-foreground">
                {Object.entries(detail.artifact_summary).map(([status, count]) => (
                  <span key={status} className="flex items-center gap-1">
                    {statusIcon(status)}
                    {count} {status}
                  </span>
                ))}
              </div>
              {job.error && (
                <p className="text-xs text-destructive">{job.error}</p>
              )}
              {detail.state_log && detail.state_log.length > 0 && (
                <div className="mt-2">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">State log</p>
                  <div className="space-y-0.5">
                    {detail.state_log.map((entry, i) => (
                      <div key={i} className="text-[11px] text-muted-foreground font-mono">
                        {new Date(entry.ts).toLocaleTimeString()} &rarr; {entry.to}
                        {entry.reason && <span className="ml-1 text-muted-foreground/60">({entry.reason})</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="py-3 text-xs text-muted-foreground">Failed to load details</p>
          )}
        </div>
      )}
    </div>
  )
}

export function GenerationsPage() {
  const { jobs, isLoading, startPolling, stopPolling } = useGenerationStore()

  useEffect(() => {
    startPolling()
    return () => stopPolling()
  }, [startPolling, stopPolling])

  const activeJobs = jobs.filter(j => j.status === 'pending' || j.status === 'running')
  const pastJobs = jobs.filter(j => j.status !== 'pending' && j.status !== 'running')

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Generations</h1>
          <p className="text-muted-foreground">Track artifact generation progress across your plots</p>
        </div>

        {isLoading && jobs.length === 0 ? (
          <div className="flex items-center justify-center h-48 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
            <Sparkles className="w-8 h-8" />
            <p className="text-sm">No generation jobs yet</p>
            <p className="text-xs">Generate artifacts from a plot to see them here</p>
          </div>
        ) : (
          <div className="space-y-6">
            {activeJobs.length > 0 && (
              <div>
                <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Active</h2>
                <div className="space-y-2">
                  {activeJobs.map(job => <JobRow key={job.id} job={job} />)}
                </div>
              </div>
            )}
            {pastJobs.length > 0 && (
              <div>
                <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Recent</h2>
                <div className="space-y-2">
                  {pastJobs.map(job => <JobRow key={job.id} job={job} />)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
