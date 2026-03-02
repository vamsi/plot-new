// =============================================================================
// OUTLINE METRICS DASHBOARD
// Visual metrics with SVG progress ring, status bars, priority breakdown
// Editable when callback props are provided (budget, dates)
// =============================================================================

import { useState } from 'react'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useScrollReveal, type OutlineGroup } from './use-outline-data'

// =============================================================================
// PROGRESS RING SVG
// =============================================================================

function ProgressRing({ percentage, size = 72 }: { percentage: number; size?: number }) {
  const strokeWidth = 5
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (percentage / 100) * circumference

  // Color based on completion level
  const strokeColor =
    percentage >= 80 ? '#22c55e' :   // green
    percentage >= 40 ? '#f59e0b' :   // amber
    '#64748b'                         // slate

  return (
    <svg width={size} height={size} className="flex-shrink-0 -rotate-90">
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
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="transition-all duration-1000"
      />
    </svg>
  )
}

// =============================================================================
// PRIORITY PILL
// =============================================================================

function PriorityPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={cn('w-2.5 h-2.5 rounded-full', color)} />
      <span className="text-sm text-foreground font-medium">{count}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

// =============================================================================
// DATE EDITOR POPOVER
// =============================================================================

function DateEditor({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  durationLabel,
}: {
  startDate: string | null
  endDate: string | null
  onStartDateChange: (date: string) => void
  onEndDateChange: (date: string) => void
  durationLabel: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left cursor-pointer group">
          <span className="text-2xl font-bold text-foreground group-hover:text-primary transition-colors">
            {durationLabel || 'Set dates'}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-3 space-y-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Start date</label>
          <input
            type="date"
            value={startDate ?? ''}
            onChange={(e) => onStartDateChange(e.target.value)}
            className="w-full h-8 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">End date</label>
          <input
            type="date"
            value={endDate ?? ''}
            onChange={(e) => onEndDateChange(e.target.value)}
            className="w-full h-8 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineMetricsProps {
  completionPct: number
  completedTasks: number
  totalTasks: number
  durationLabel: string
  totalHours: number
  riskCount: number
  groups: OutlineGroup[]
  animated?: boolean
  // Edit props (optional — absent means read-only)
  startDate?: string | null
  endDate?: string | null
  onStartDateChange?: (date: string) => void
  onEndDateChange?: (date: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineMetrics({
  completionPct,
  completedTasks,
  totalTasks,
  durationLabel,
  totalHours,
  riskCount,
  groups,
  animated = true,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
}: OutlineMetricsProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  const canEditDates = !!(onStartDateChange && onEndDateChange)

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

  const riskColor =
    riskCount === 0 ? 'text-green-600' :
    riskCount <= 2 ? 'text-yellow-600' :
    'text-red-500'

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-100',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="outline-section pb-8">
        <h2 className="outline-heading mb-5">At a Glance</h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Overall Progress */}
          <div className="outline-card p-4 flex flex-col items-center text-center">
            <ProgressRing percentage={completionPct} />
            <p className="text-2xl font-bold text-foreground mt-2">{completionPct}%</p>
            <p className="text-xs text-muted-foreground">Complete</p>
          </div>

          {/* Task Count */}
          <div className="outline-card p-4">
            <p className="outline-heading mb-2">Tasks</p>
            <p className="text-2xl font-bold text-foreground">{totalTasks}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{completedTasks} done</p>
            {/* Mini status bar */}
            {totalTasks > 0 && (
              <div className="flex h-1.5 rounded-full overflow-hidden mt-3 bg-border">
                {statusCounts.done > 0 && (
                  <div className="bg-green-500" style={{ width: `${(statusCounts.done / totalTasks) * 100}%` }} />
                )}
                {statusCounts.in_progress > 0 && (
                  <div className="bg-orange-500" style={{ width: `${(statusCounts.in_progress / totalTasks) * 100}%` }} />
                )}
                {statusCounts.review > 0 && (
                  <div className="bg-purple-500" style={{ width: `${(statusCounts.review / totalTasks) * 100}%` }} />
                )}
              </div>
            )}
          </div>

          {/* Duration */}
          <div className="outline-card p-4">
            <p className="outline-heading mb-2">Duration</p>
            {canEditDates ? (
              <DateEditor
                startDate={startDate ?? null}
                endDate={endDate ?? null}
                onStartDateChange={onStartDateChange!}
                onEndDateChange={onEndDateChange!}
                durationLabel={durationLabel}
              />
            ) : (
              <p className="text-2xl font-bold text-foreground">{durationLabel}</p>
            )}
            {totalHours > 0 && (
              <p className="text-xs text-muted-foreground mt-0.5">~{Math.round(totalHours)}h estimated</p>
            )}
          </div>

          {/* Risk Summary */}
          <div className="outline-card p-4">
            <p className="outline-heading mb-2">Risks</p>
            <p className={cn('text-2xl font-bold', riskColor)}>
              {riskCount === 0 ? 'None' : riskCount}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {riskCount === 0 ? 'No risks identified' : `${riskCount} risk${riskCount > 1 ? 's' : ''} identified`}
            </p>
          </div>
        </div>

        {/* Priority breakdown */}
        {(priorityCounts.urgent > 0 || priorityCounts.high > 0) && (
          <div className="mt-3 outline-card p-4">
            <p className="outline-heading mb-3">Priority Distribution</p>
            <div className="flex items-center gap-4 flex-wrap">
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
    </div>
  )
}
