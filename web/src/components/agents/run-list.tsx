// =============================================================================
// RUN LIST — History of agent runs with step-by-step trace view
// =============================================================================

import { useState, memo } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CheckCircle2, XCircle, Loader2, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react'
import type { AgentRun, AgentRunStep } from '@/types'

function formatDuration(start: string, end?: string): string {
  if (!end) return 'running...'
  const ms = new Date(end).getTime() - new Date(start).getTime()
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr)
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const StatusIcon = memo(function StatusIcon({ status }: { status: string }) {
  if (status === 'completed') return <CheckCircle2 className="size-4 text-green-500" />
  if (status === 'failed') return <XCircle className="size-4 text-destructive" />
  return <Loader2 className="size-4 text-muted-foreground animate-spin" />
})

// ---------------------------------------------------------------------------
// Trace step renderer
// ---------------------------------------------------------------------------

const TraceStep = memo(function TraceStep({ step }: { step: AgentRunStep }) {
  if (step.type === 'thinking') {
    return (
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">{step.step}</span>
          <div className="flex-1 w-px bg-border mt-1" />
        </div>
        <div className="pb-3 flex-1 min-w-0">
          <span className="text-[10px] font-medium uppercase text-muted-foreground">Thinking</span>
          {step.content && (
            <p className="text-xs text-muted-foreground italic mt-0.5 border-l-2 border-muted pl-2 whitespace-pre-wrap">
              {step.content}
            </p>
          )}
        </div>
      </div>
    )
  }

  if (step.type === 'tool_call') {
    return (
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">{step.step}</span>
          <div className="flex-1 w-px bg-border mt-1" />
        </div>
        <div className="pb-3 flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Badge
              variant={step.is_error ? 'destructive' : 'outline'}
              className="text-[10px]"
            >
              {step.tool || 'tool'}
            </Badge>
            {step.is_error && <span className="text-[10px] text-destructive font-medium">Error</span>}
          </div>
          {step.args && Object.keys(step.args).length > 0 && (
            <pre className="text-[11px] bg-muted p-1.5 rounded mt-1 overflow-x-auto">
              {JSON.stringify(step.args, null, 2)}
            </pre>
          )}
          {step.result_summary && (
            <p className={`text-xs mt-1 ${step.is_error ? 'text-destructive' : 'text-muted-foreground'}`}>
              {step.result_summary}
            </p>
          )}
        </div>
      </div>
    )
  }

  if (step.type === 'limit_reached' || step.type === 'token_limit_reached') {
    return (
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">{step.step}</span>
          <div className="flex-1 w-px bg-border mt-1" />
        </div>
        <div className="pb-3 flex-1 min-w-0 flex items-center gap-2">
          <AlertTriangle className="size-3.5 text-amber-500 flex-shrink-0" />
          <span className="text-xs text-amber-600 font-medium">
            {step.type === 'token_limit_reached' ? 'Token limit reached' : 'Action limit reached'}
          </span>
          {step.content && <span className="text-xs text-muted-foreground">{step.content}</span>}
        </div>
      </div>
    )
  }

  if (step.type === 'delegation') {
    return (
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">{step.step}</span>
          <div className="flex-1 w-px bg-teal-300 mt-1" />
        </div>
        <div className="pb-3 flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Badge className="text-[10px] bg-teal-500/10 text-teal-600 border-teal-300">
              delegation
            </Badge>
            <span className="text-xs text-muted-foreground">{step.tool || ''}</span>
          </div>
          {step.args && 'task' in step.args && (
            <p className="text-xs text-muted-foreground mt-0.5 italic">
              &quot;{String(step.args.task)}&quot;
            </p>
          )}
          {step.result_summary && (
            <p className={`text-xs mt-1 ${step.is_error ? 'text-destructive' : 'text-teal-600'}`}>
              {step.result_summary}
            </p>
          )}
        </div>
      </div>
    )
  }

  // openai_fallback or unknown type
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">{step.step}</span>
        <div className="flex-1 w-px bg-border mt-1" />
      </div>
      <div className="pb-3 flex-1 min-w-0">
        <Badge variant="secondary" className="text-[10px]">{step.type}</Badge>
        {step.content && <p className="text-xs text-muted-foreground mt-0.5">{step.content}</p>}
      </div>
    </div>
  )
})

// ---------------------------------------------------------------------------
// Run row
// ---------------------------------------------------------------------------

interface RunRowProps {
  run: AgentRun
}

const RunRow = memo(function RunRow({ run }: RunRowProps) {
  const [expanded, setExpanded] = useState(false)
  const steps = run.run_steps || []

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-3 w-full p-3 hover:bg-muted/50 transition-colors text-left"
      >
        {expanded ? <ChevronDown className="size-3.5 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="size-3.5 text-muted-foreground flex-shrink-0" />}
        <StatusIcon status={run.status} />
        {run.invocation_depth > 0 && (
          <Badge variant="outline" className="text-[10px] text-teal-600 border-teal-300">
            depth {run.invocation_depth}
          </Badge>
        )}
        <div className="flex-1 min-w-0">
          <span className="text-sm">
            {run.actions_taken.length > 0
              ? `${run.actions_taken.length} action${run.actions_taken.length !== 1 ? 's' : ''}`
              : run.status === 'failed' ? 'Failed' : 'No actions'}
          </span>
        </div>
        <span className="text-xs text-muted-foreground flex-shrink-0">
          {run.tokens_used > 0 && `${run.tokens_used} tokens · `}
          {formatDuration(run.started_at, run.finished_at)}
        </span>
        <span className="text-xs text-muted-foreground flex-shrink-0">
          {formatTime(run.started_at)}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-border p-3 space-y-3 bg-muted/20">
          {/* Actions */}
          {run.actions_taken.length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Actions</h4>
              {run.actions_taken.map((a, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <Badge variant="outline" className="text-[10px] flex-shrink-0">{a.action}</Badge>
                  <span className="text-muted-foreground">{a.summary}</span>
                </div>
              ))}
            </div>
          )}

          {/* Trace */}
          {steps.length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Trace</h4>
              <div className="mt-1">
                {steps.map((s, i) => (
                  <TraceStep key={i} step={s} />
                ))}
              </div>
            </div>
          )}

          {/* Result */}
          {run.result_summary && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Result</h4>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{run.result_summary}</p>
            </div>
          )}

          {/* Error */}
          {run.error_message && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Error</h4>
              <p className="text-sm text-destructive whitespace-pre-wrap">{run.error_message}</p>
            </div>
          )}

          {/* Trigger payload */}
          {run.trigger_payload && Object.keys(run.trigger_payload).length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Trigger Payload</h4>
              <pre className="text-xs bg-muted p-2 rounded overflow-x-auto">
                {JSON.stringify(run.trigger_payload, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

// ---------------------------------------------------------------------------
// Run list
// ---------------------------------------------------------------------------

interface RunListProps {
  runs: AgentRun[]
  loading?: boolean
  onLoadMore?: () => void
  hasMore?: boolean
}

export const RunList = memo(function RunList({ runs, loading, onLoadMore, hasMore }: RunListProps) {
  if (loading && runs.length === 0) {
    return (
      <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 mr-2 animate-spin" />
        Loading runs...
      </div>
    )
  }

  if (runs.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-muted-foreground">
        No runs yet. Test your agent or send a webhook to get started.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {runs.map((r) => (
        <RunRow key={r.id} run={r} />
      ))}
      {hasMore && onLoadMore && (
        <div className="text-center pt-2">
          <Button variant="ghost" size="sm" onClick={onLoadMore} disabled={loading}>
            {loading ? 'Loading...' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  )
})
