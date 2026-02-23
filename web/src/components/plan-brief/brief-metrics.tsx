// =============================================================================
// PLAN BRIEF METRICS
// Visual metrics dashboard with progress rings and stat cards
// =============================================================================

import { useScrollReveal } from '@/components/outline'
import type { OutlinePhase } from '@/components/outline'

interface BriefMetricsProps {
  completionPct: number
  completedTasks: number
  totalTasks: number
  durationLabel: string
  totalHours: number
  riskCount: number
  phases: OutlinePhase[]
}

export function BriefMetrics({
  completionPct,
  completedTasks,
  totalTasks,
  durationLabel,
  totalHours,
  riskCount,
  phases,
}: BriefMetricsProps) {
  const { ref, isVisible } = useScrollReveal()

  // Status distribution
  const statusCounts = { todo: 0, in_progress: 0, done: 0, blocked: 0 }
  phases.forEach(phase => {
    phase.tasks.forEach(task => {
      const s = task.status as keyof typeof statusCounts
      if (s in statusCounts) statusCounts[s]++
    })
  })

  // Priority distribution
  const priorityCounts = { critical: 0, high: 0, medium: 0, low: 0 }
  phases.forEach(phase => {
    phase.tasks.forEach(task => {
      const p = task.priority as keyof typeof priorityCounts
      if (p in priorityCounts) priorityCounts[p]++
    })
  })

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-12">
        <h2 className="brief-section-heading mb-8">At a Glance</h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Overall Progress */}
          <div className="brief-card p-5 flex flex-col items-center text-center">
            <LargeProgressRing percentage={completionPct} />
            <p className="text-2xl font-bold text-foreground mt-3">{completionPct}%</p>
            <p className="text-xs text-muted-foreground">Complete</p>
          </div>

          {/* Task Count */}
          <div className="brief-card p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-3">Tasks</p>
            <p className="text-3xl font-bold text-foreground">{totalTasks}</p>
            <p className="text-xs text-muted-foreground mt-1">{completedTasks} done</p>
            {/* Mini status bar */}
            <div className="flex h-2 rounded-full overflow-hidden mt-3 bg-border">
              {statusCounts.done > 0 && (
                <div className="bg-green-500" style={{ width: `${(statusCounts.done / totalTasks) * 100}%` }} />
              )}
              {statusCounts.in_progress > 0 && (
                <div className="bg-orange-500" style={{ width: `${(statusCounts.in_progress / totalTasks) * 100}%` }} />
              )}
              {statusCounts.blocked > 0 && (
                <div className="bg-red-500" style={{ width: `${(statusCounts.blocked / totalTasks) * 100}%` }} />
              )}
            </div>
          </div>

          {/* Duration */}
          <div className="brief-card p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-3">Duration</p>
            <p className="text-3xl font-bold text-foreground">{durationLabel}</p>
            {totalHours > 0 && (
              <p className="text-xs text-muted-foreground mt-1">~{Math.round(totalHours)}h estimated</p>
            )}
          </div>

          {/* Risk Summary */}
          <div className="brief-card p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-3">Risks</p>
            <p className={`text-3xl font-bold ${riskCount === 0 ? 'text-green-600' : riskCount <= 2 ? 'text-yellow-600' : 'text-red-500'}`}>
              {riskCount === 0 ? 'None' : riskCount}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {riskCount === 0 ? 'No risks identified' : `${riskCount} risk${riskCount > 1 ? 's' : ''} identified`}
            </p>
          </div>
        </div>

        {/* Priority breakdown */}
        {(priorityCounts.critical > 0 || priorityCounts.high > 0) && (
          <div className="mt-4 brief-card p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-3">Priority Distribution</p>
            <div className="flex items-center gap-4 flex-wrap">
              {priorityCounts.critical > 0 && (
                <PriorityPill label="Critical" count={priorityCounts.critical} color="bg-red-500" />
              )}
              {priorityCounts.high > 0 && (
                <PriorityPill label="High" count={priorityCounts.high} color="bg-orange-500" />
              )}
              {priorityCounts.medium > 0 && (
                <PriorityPill label="Medium" count={priorityCounts.medium} color="bg-blue-500" />
              )}
              {priorityCounts.low > 0 && (
                <PriorityPill label="Low" count={priorityCounts.low} color="bg-slate-400" />
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function PriorityPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`w-2.5 h-2.5 rounded-full ${color}`} />
      <span className="text-sm text-foreground font-medium">{count}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function LargeProgressRing({ percentage }: { percentage: number }) {
  const size = 80
  const strokeWidth = 6
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (percentage / 100) * circumference

  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-border"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="transition-all duration-1000"
      />
    </svg>
  )
}
