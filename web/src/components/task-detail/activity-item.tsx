// =============================================================================
// ACTIVITY ITEM — Minimal single-line activity entries with value transitions
// =============================================================================

import { cn } from '@/lib/utils'
import { ArrowRight } from 'lucide-react'
import type { TimelineActivity } from '@/types'

interface ActivityItemProps {
  activity: TimelineActivity
}

function formatTimeAgo(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// ── Status ───────────────────────────────────────────────────────────────────

const STATUS_DOT: Record<string, string> = {
  todo: 'bg-zinc-400',
  in_progress: 'bg-blue-500',
  review: 'bg-amber-500',
  done: 'bg-green-500',
  cancelled: 'bg-red-400',
}

const STATUS_LABEL: Record<string, string> = {
  todo: 'Todo',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
  cancelled: 'Cancelled',
}

function StatusChip({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', STATUS_DOT[value] || 'bg-zinc-400')} />
      <span className="text-foreground/70">{STATUS_LABEL[value] || value}</span>
    </span>
  )
}

// ── Priority ─────────────────────────────────────────────────────────────────

const PRIORITY_COLOR: Record<string, string> = {
  urgent: 'text-red-500',
  high: 'text-orange-500',
  medium: 'text-amber-500',
  low: 'text-blue-400',
}

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

function PriorityChip({ value }: { value: string }) {
  return (
    <span className={cn('font-medium', PRIORITY_COLOR[value] || 'text-foreground/70')}>
      {PRIORITY_LABEL[value] || value}
    </span>
  )
}

// ── Generic value chip ───────────────────────────────────────────────────────

function ValueChip({ field, value }: { field: string; value: string }) {
  if (field === 'status') return <StatusChip value={value} />
  if (field === 'priority') return <PriorityChip value={value} />
  return <span className="text-foreground/70 font-medium">{value}</span>
}

// ── Transition arrow ─────────────────────────────────────────────────────────

function Transition({ field, from, to }: { field: string; from: string; to: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] min-w-0">
      <span className="truncate max-w-[120px]"><ValueChip field={field} value={from} /></span>
      <ArrowRight size={10} className="text-muted-foreground/25 shrink-0" />
      <span className="truncate max-w-[120px]"><ValueChip field={field} value={to} /></span>
    </span>
  )
}

// ── Extract display values ───────────────────────────────────────────────────

function getDisplayPair(activity: TimelineActivity): {
  field: string
  from: string | null
  to: string | null
} | null {
  const oldVal = activity.old_value as Record<string, unknown> | undefined
  const newVal = activity.new_value as Record<string, unknown> | undefined
  if (!newVal) return null

  // Property changes (custom properties) — use display field
  if (newVal.property && typeof newVal.display === 'string') {
    return {
      field: 'property',
      from: (oldVal?.display as string) || null,
      to: newVal.display,
    }
  }

  // Task field changes — status, priority, due_date, etc.
  for (const key of ['status', 'priority', 'due_date']) {
    if (key in (newVal || {})) {
      const toVal = String(newVal[key] ?? '')
      const fromVal = oldVal && key in oldVal ? String(oldVal[key] ?? '') : null
      if (toVal) return { field: key, from: fromVal, to: toVal }
    }
  }

  return null
}

// ── Field labels ─────────────────────────────────────────────────────────────

const FIELD_LABELS: Record<string, string> = {
  status: 'status',
  priority: 'priority',
  due_date: 'due date',
}

// ── Component ────────────────────────────────────────────────────────────────

export function ActivityItem({ activity }: ActivityItemProps) {
  if (activity.activity_type === 'comment_added') return null

  const pair = getDisplayPair(activity)

  // Build label
  let label: string
  if (activity.activity_type === 'created') {
    label = 'Created this task'
  } else if (activity.activity_type === 'assigned') {
    label = 'Assigned this task'
  } else if (activity.activity_type === 'dependency_added') {
    label = 'Added a dependency'
  } else if (activity.activity_type === 'artifact_added') {
    label = 'Added an artifact'
  } else if (pair && pair.field === 'property') {
    // Custom property — use description which has property name
    label = activity.description || 'Changed property'
  } else if (pair && pair.from && pair.to) {
    label = `Changed ${FIELD_LABELS[pair.field] || pair.field}`
  } else if (activity.description) {
    label = activity.description
  } else {
    label = 'Updated this task'
  }

  return (
    <div className="flex items-center gap-2.5 py-1.5 px-1 text-[12px] text-muted-foreground/60 leading-normal min-w-0 overflow-hidden">
      {/* Timeline dot */}
      <span className="w-1 h-1 rounded-full bg-border shrink-0" />

      {/* Label */}
      <span className="truncate shrink min-w-0">{label}</span>

      {/* From → To transition */}
      {pair && pair.from && pair.to && (
        <Transition field={pair.field} from={pair.from} to={pair.to} />
      )}

      {/* Set to (no old value) */}
      {pair && !pair.from && pair.to && (
        <span className="text-[11px] truncate max-w-[120px]">
          <ValueChip field={pair.field} value={pair.to} />
        </span>
      )}

      {/* Timestamp */}
      <span className="ml-auto text-[10px] text-muted-foreground/30 shrink-0 tabular-nums">
        {formatTimeAgo(activity.created_at)}
      </span>
    </div>
  )
}
