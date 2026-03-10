import { memo, useState } from 'react'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Play, Trash2, ChevronDown, ChevronUp, Clock, Zap, Loader } from 'lucide-react'
import type { Automation } from '@/types'

interface AutomationCardProps {
  automation: Automation
  onToggle: (id: string, enabled: boolean) => void
  onTest: (id: string) => void
  onDelete: (id: string) => void
  onViewRuns: (id: string) => void
  testing?: boolean
}

function formatTrigger(automation: Automation): string {
  if (automation.trigger_type === 'schedule') {
    const cron = automation.trigger_config?.cron as string | undefined
    if (cron === '0 9 * * *') return 'Every day at 9am'
    if (cron === '0 9 * * 1') return 'Every Monday at 9am'
    return cron ? `Cron: ${cron}` : 'Scheduled'
  }
  if (automation.trigger_type === 'event') {
    const event = automation.trigger_config?.event_type as string | undefined
    return event ? `On ${event.replace('.', ' ')}` : 'Event-triggered'
  }
  return 'Manual'
}

function formatTime(dateStr?: string | null): string {
  if (!dateStr) return 'Never'
  const d = new Date(dateStr)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  if (diff < 60000) return 'Just now'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
  return d.toLocaleDateString()
}

export const AutomationCard = memo(function AutomationCard({
  automation,
  onToggle,
  onTest,
  onDelete,
  onViewRuns,
  testing,
}: AutomationCardProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={cn(
      'rounded-lg border border-border bg-background p-4 transition-colors',
      !automation.is_enabled && 'opacity-60',
    )}>
      <div className="flex items-start gap-3">
        <span className="text-xl flex-shrink-0">{automation.icon}</span>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-foreground truncate">{automation.name}</h3>
            {automation.last_status === 'failed' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-destructive/10 text-destructive font-medium">Failed</span>
            )}
          </div>

          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              {automation.trigger_type === 'schedule' ? <Clock className="size-3" /> : <Zap className="size-3" />}
              {formatTrigger(automation)}
            </span>
            {automation.run_count > 0 && (
              <span>{automation.run_count} runs</span>
            )}
            {automation.last_run_at && (
              <span>Last: {formatTime(automation.last_run_at)}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onTest(automation.id)}
            disabled={testing}
            aria-label="Test run"
          >
            {testing ? <Loader className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
          </Button>
          <Switch
            checked={automation.is_enabled}
            onCheckedChange={(checked) => onToggle(automation.id, checked)}
            aria-label={automation.is_enabled ? 'Disable' : 'Enable'}
          />
        </div>
      </div>

      {/* Expand/collapse for prompt + actions */}
      <div className="mt-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          {expanded ? 'Less' : 'Details'}
        </button>

        {expanded && (
          <div className="mt-2 space-y-2">
            {automation.prompt && (
              <p className="text-xs text-muted-foreground bg-muted/50 rounded p-2 whitespace-pre-wrap">
                {automation.prompt}
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => onViewRuns(automation.id)}>
                View runs
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onDelete(automation.id)}
                className="text-destructive hover:text-destructive"
                aria-label="Delete automation"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
})
