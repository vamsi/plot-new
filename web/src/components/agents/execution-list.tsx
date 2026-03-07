// =============================================================================
// EXECUTION LIST — History of agent executions
// =============================================================================

import { useState, memo } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CheckCircle2, XCircle, Loader2, ChevronDown, ChevronRight } from 'lucide-react'
import type { AgentExecution } from '@/types'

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

interface ExecutionRowProps {
  execution: AgentExecution
}

const ExecutionRow = memo(function ExecutionRow({ execution }: ExecutionRowProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-3 w-full p-3 hover:bg-muted/50 transition-colors text-left"
      >
        {expanded ? <ChevronDown className="size-3.5 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="size-3.5 text-muted-foreground flex-shrink-0" />}
        <StatusIcon status={execution.status} />
        <div className="flex-1 min-w-0">
          <span className="text-sm">
            {execution.actions_taken.length > 0
              ? `${execution.actions_taken.length} action${execution.actions_taken.length !== 1 ? 's' : ''}`
              : execution.status === 'failed' ? 'Failed' : 'No actions'}
          </span>
        </div>
        <span className="text-xs text-muted-foreground flex-shrink-0">
          {execution.tokens_used > 0 && `${execution.tokens_used} tokens · `}
          {formatDuration(execution.started_at, execution.finished_at)}
        </span>
        <span className="text-xs text-muted-foreground flex-shrink-0">
          {formatTime(execution.started_at)}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-border p-3 space-y-3 bg-muted/20">
          {/* Actions */}
          {execution.actions_taken.length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Actions</h4>
              {execution.actions_taken.map((a, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <Badge variant="outline" className="text-[10px] flex-shrink-0">{a.action}</Badge>
                  <span className="text-muted-foreground">{a.summary}</span>
                </div>
              ))}
            </div>
          )}

          {/* Result */}
          {execution.result_summary && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Result</h4>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{execution.result_summary}</p>
            </div>
          )}

          {/* Error */}
          {execution.error_message && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Error</h4>
              <p className="text-sm text-destructive whitespace-pre-wrap">{execution.error_message}</p>
            </div>
          )}

          {/* Trigger payload */}
          {execution.trigger_payload && Object.keys(execution.trigger_payload).length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-muted-foreground uppercase">Trigger Payload</h4>
              <pre className="text-xs bg-muted p-2 rounded overflow-x-auto">
                {JSON.stringify(execution.trigger_payload, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

interface ExecutionListProps {
  executions: AgentExecution[]
  loading?: boolean
  onLoadMore?: () => void
  hasMore?: boolean
}

export const ExecutionList = memo(function ExecutionList({ executions, loading, onLoadMore, hasMore }: ExecutionListProps) {
  if (loading && executions.length === 0) {
    return (
      <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 mr-2 animate-spin" />
        Loading runs...
      </div>
    )
  }

  if (executions.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-muted-foreground">
        No runs yet. Test your agent or send a webhook to get started.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {executions.map((ex) => (
        <ExecutionRow key={ex.id} execution={ex} />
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
