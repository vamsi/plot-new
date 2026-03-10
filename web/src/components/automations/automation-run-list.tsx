import { memo, useState } from 'react'
import { cn } from '@/lib/utils'
import { ChevronDown, ChevronUp, CheckCircle, XCircle, Loader } from 'lucide-react'
import type { AutomationRun } from '@/types'

interface AutomationRunListProps {
  runs: AutomationRun[]
  loading?: boolean
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'completed') return <CheckCircle className="size-3.5 text-emerald-500" />
  if (status === 'failed') return <XCircle className="size-3.5 text-destructive" />
  return <Loader className="size-3.5 text-amber-500 animate-spin" />
}

function formatDuration(start: string, end?: string): string {
  if (!end) return 'Running...'
  const ms = new Date(end).getTime() - new Date(start).getTime()
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

const RunRow = memo(function RunRow({ run }: { run: AutomationRun }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-muted/30 transition-colors text-left"
      >
        <StatusIcon status={run.status} />
        <span className="text-xs text-foreground flex-1 truncate">
          {run.actions_taken?.length || 0} actions
        </span>
        <span className="text-[10px] text-muted-foreground">
          {run.tokens_used ? `${run.tokens_used} tok` : ''}
        </span>
        <span className="text-[10px] text-muted-foreground">
          {formatDuration(run.started_at, run.finished_at)}
        </span>
        <span className="text-[10px] text-muted-foreground">
          {new Date(run.started_at).toLocaleTimeString()}
        </span>
        {expanded ? <ChevronUp className="size-3 text-muted-foreground" /> : <ChevronDown className="size-3 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-2">
          {/* Actions */}
          {run.actions_taken && run.actions_taken.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground uppercase">Actions</span>
              {run.actions_taken.map((a, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs">
                  <span className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono shrink-0">{a.action}</span>
                  <span className="text-muted-foreground">{a.summary}</span>
                </div>
              ))}
            </div>
          )}

          {/* Steps */}
          {run.run_steps && run.run_steps.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground uppercase">Trace</span>
              {run.run_steps.map((step, i) => (
                <div key={i} className="text-xs text-muted-foreground">
                  {step.type === 'thinking' && (
                    <span className="italic">{step.content}</span>
                  )}
                  {step.type === 'tool_call' && (
                    <span>
                      <span className="px-1 py-0.5 rounded bg-blue-500/10 text-blue-600 text-[10px] font-mono">{step.tool}</span>
                      {' '}{step.result_summary}
                    </span>
                  )}
                  {(step.type === 'limit_reached' || step.type === 'token_limit_reached') && (
                    <span className="text-amber-600">{step.content}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Result */}
          {run.result_summary && (
            <div>
              <span className="text-[10px] font-medium text-muted-foreground uppercase">Result</span>
              <p className="text-xs text-foreground mt-0.5">{run.result_summary}</p>
            </div>
          )}

          {/* Error */}
          {run.error_message && (
            <div>
              <span className="text-[10px] font-medium text-destructive uppercase">Error</span>
              <p className="text-xs text-destructive mt-0.5">{run.error_message}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

export const AutomationRunList = memo(function AutomationRunList({ runs, loading }: AutomationRunListProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader className="size-4 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (runs.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-muted-foreground">
        No runs yet. Test your automation to see results here.
      </div>
    )
  }

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      {runs.map((run) => (
        <RunRow key={run.id} run={run} />
      ))}
    </div>
  )
})
