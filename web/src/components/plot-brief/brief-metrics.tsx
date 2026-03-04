// =============================================================================
// PLOT BRIEF METRICS
// Visual metrics dashboard — infographic-quality stat cards
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { OutlineGroup } from '@/components/outline'

interface BriefMetricsProps {
  completionPct: number
  completedTasks: number
  totalTasks: number
  durationLabel: string
  totalHours: number
  riskCount: number
  groups: OutlineGroup[]
}

export function BriefMetrics({
  completionPct,
  completedTasks,
  totalTasks,
  durationLabel,
  totalHours,
  riskCount,
  groups,
}: BriefMetricsProps) {
  const { ref, isVisible } = useScrollReveal()

  // Status distribution
  const statusCounts = { todo: 0, in_progress: 0, review: 0, done: 0 }
  groups.forEach(group => {
    group.tasks.forEach(task => {
      const s = task.status as keyof typeof statusCounts
      if (s in statusCounts) statusCounts[s]++
    })
  })

  // Priority distribution
  const priorityCounts = { urgent: 0, high: 0, medium: 0, low: 0 }
  groups.forEach(group => {
    group.tasks.forEach(task => {
      if (!task.priority) return
      const p = task.priority as keyof typeof priorityCounts
      if (p in priorityCounts) priorityCounts[p]++
    })
  })

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-14">
        <h2 className="brief-section-heading mb-8">At a Glance</h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Overall Progress */}
          <div className="brief-card p-6 flex flex-col items-center text-center relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/[0.04] to-transparent" />
            <div className="relative">
              <LargeProgressRing percentage={completionPct} />
              <p className="text-3xl font-bold text-foreground mt-3 tabular-nums">{completionPct}%</p>
              <p className="text-xs text-muted-foreground mt-0.5 font-medium">Complete</p>
            </div>
          </div>

          {/* Task Count */}
          <div className="brief-card p-6 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-500/[0.04] to-transparent" />
            <div className="relative">
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold mb-3">Tasks</p>
              <p className="text-3xl font-bold text-foreground tabular-nums">{totalTasks}</p>
              <p className="text-xs text-muted-foreground mt-1">{completedTasks} completed</p>
              {/* Status bar */}
              <div className="flex h-2 rounded-full overflow-hidden mt-4 bg-border/60">
                {statusCounts.done > 0 && (
                  <div className="bg-emerald-500 transition-all duration-700" style={{ width: `${(statusCounts.done / totalTasks) * 100}%` }} />
                )}
                {statusCounts.in_progress > 0 && (
                  <div className="bg-blue-500 transition-all duration-700" style={{ width: `${(statusCounts.in_progress / totalTasks) * 100}%` }} />
                )}
                {statusCounts.review > 0 && (
                  <div className="bg-purple-500 transition-all duration-700" style={{ width: `${(statusCounts.review / totalTasks) * 100}%` }} />
                )}
              </div>
              {/* Status legend */}
              <div className="flex items-center gap-3 mt-2">
                {statusCounts.done > 0 && (
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{statusCounts.done}
                  </span>
                )}
                {statusCounts.in_progress > 0 && (
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />{statusCounts.in_progress}
                  </span>
                )}
                {statusCounts.review > 0 && (
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />{statusCounts.review}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Duration */}
          <div className="brief-card p-6 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-amber-500/[0.04] to-transparent" />
            <div className="relative">
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold mb-3">Duration</p>
              <p className="text-3xl font-bold text-foreground">{durationLabel}</p>
              {totalHours > 0 && (
                <p className="text-xs text-muted-foreground mt-1">~{Math.round(totalHours)}h estimated</p>
              )}
            </div>
          </div>

          {/* Risk Summary */}
          <div className="brief-card p-6 relative overflow-hidden">
            <div className={cn(
              'absolute inset-0 bg-gradient-to-br to-transparent',
              riskCount === 0 ? 'from-emerald-500/[0.04]' : riskCount <= 2 ? 'from-amber-500/[0.04]' : 'from-red-500/[0.04]',
            )} />
            <div className="relative">
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold mb-3">Risks</p>
              <p className={cn(
                'text-3xl font-bold',
                riskCount === 0 ? 'text-emerald-600 dark:text-emerald-400' : riskCount <= 2 ? 'text-amber-600 dark:text-amber-400' : 'text-red-500',
              )}>
                {riskCount === 0 ? 'None' : riskCount}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {riskCount === 0 ? 'No risks identified' : `${riskCount} risk${riskCount > 1 ? 's' : ''} flagged`}
              </p>
            </div>
          </div>
        </div>

        {/* Priority breakdown */}
        {(priorityCounts.urgent > 0 || priorityCounts.high > 0) && (
          <div className="mt-4 brief-card p-6">
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold mb-4">Priority Distribution</p>
            <div className="flex items-center gap-5 flex-wrap">
              {priorityCounts.urgent > 0 && (
                <PriorityPill label="Urgent" count={priorityCounts.urgent} color="bg-red-500" />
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
    <div className="flex items-center gap-2.5">
      <div className={`w-3 h-3 rounded-full ${color} shadow-sm`} />
      <span className="text-sm text-foreground font-bold tabular-nums">{count}</span>
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
    </div>
  )
}

function LargeProgressRing({ percentage }: { percentage: number }) {
  const size = 88
  const strokeWidth = 7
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
        className="text-border/60"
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
