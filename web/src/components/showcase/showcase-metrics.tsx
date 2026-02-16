// =============================================================================
// SHOWCASE METRICS DASHBOARD
// 4-column responsive grid of key plan statistics
// =============================================================================

import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-showcase-data'

// =============================================================================
// METRIC CARD
// =============================================================================

interface MetricCardProps {
  label: string
  value: string
  progress?: number
  accent?: string
}

function MetricCard({ label, value, progress, accent }: MetricCardProps) {
  return (
    <div className="border border-border rounded-xl p-4 bg-card">
      <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">
        {label}
      </span>
      <div className="mt-2 flex items-baseline gap-1">
        <span className={cn('text-2xl font-semibold', accent || 'text-foreground')}>
          {value}
        </span>
      </div>
      {progress != null && (
        <Progress value={progress} className="h-1.5 mt-3" />
      )}
    </div>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface ShowcaseMetricsProps {
  completionPct: number
  completedTasks: number
  totalTasks: number
  durationLabel: string
  totalHours: number
  riskCount: number
  totalBudgetFormatted: string
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ShowcaseMetrics({
  completionPct,
  completedTasks,
  totalTasks,
  durationLabel,
  totalHours,
  riskCount,
  totalBudgetFormatted,
}: ShowcaseMetricsProps) {
  const { ref, isVisible } = useScrollReveal()

  const riskAccent =
    riskCount === 0 ? 'text-green-600' :
    riskCount <= 2 ? 'text-yellow-600' :
    'text-destructive'

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-100',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-10">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricCard
            label="Completion"
            value={`${completionPct}%`}
            progress={completionPct}
          />
          <MetricCard
            label="Duration"
            value={durationLabel}
          />
          {totalHours > 0 ? (
            <MetricCard
              label="Est. Hours"
              value={`${Math.round(totalHours)}`}
            />
          ) : totalBudgetFormatted ? (
            <MetricCard
              label="Budget"
              value={totalBudgetFormatted}
            />
          ) : (
            <MetricCard
              label="Tasks"
              value={`${completedTasks}/${totalTasks}`}
              progress={completionPct}
            />
          )}
          <MetricCard
            label="Risks"
            value={riskCount === 0 ? 'None' : `${riskCount} found`}
            accent={riskAccent}
          />
        </div>
      </div>
    </div>
  )
}
