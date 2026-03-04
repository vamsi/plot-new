// =============================================================================
// TIMELINE BAR — Individual task bar with resize handles + dependency dots
// =============================================================================

import { cn } from '@/lib/utils'
import type { Task } from '@/types'
import { DEP_COLOR_BLOCKING, DEP_COLOR_BLOCKED } from './dependency-arrows'

interface TimelineBarProps {
  task: Task
  groupColor: string
  left: number
  width: number
  isDragging: boolean
  onMouseDown: (e: React.MouseEvent) => void
  dayWidth: number
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  hasBlockedBy: boolean
  hasBlocking: boolean
}

export function TimelineBar({
  task,
  groupColor,
  left,
  width,
  isDragging,
  onMouseDown,
  dayWidth,
  onMouseEnter,
  onMouseLeave,
  hasBlockedBy,
  hasBlocking,
}: TimelineBarProps) {
  const isDone = task.status === 'done'
  const isReview = task.status === 'review'
  const isInProgress = task.status === 'in_progress'

  const bgColor = isDone
    ? 'var(--muted-foreground)'
    : isReview
      ? 'var(--status-review)'
      : isInProgress
        ? groupColor
        : `${groupColor}80`

  return (
    <div
      data-task-id={task.id}
      className={cn(
        'absolute top-1/2 -translate-y-1/2 h-7 rounded-md group/bar',
        'hover:brightness-110 hover:shadow-md transition-shadow',
        isDone && 'task-done',
        isDragging ? 'cursor-grabbing opacity-80 shadow-lg z-20' : 'cursor-grab',
      )}
      style={{
        left,
        width: Math.max(dayWidth, width),
        backgroundColor: bgColor,
        boxShadow: isDragging ? undefined : `0 1px 3px ${bgColor}40`,
      }}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      title={task.title}
    >
      {/* Left resize handle */}
      <div className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-l-md" />
      {/* Content — hide text at high zoom (quarter/year) where bars are too narrow */}
      {dayWidth >= 10 && (
        <div className="h-full flex items-center px-2.5 overflow-hidden pointer-events-none">
          <span className="text-[10px] text-white truncate font-semibold drop-shadow-sm">{task.title}</span>
        </div>
      )}
      {/* Right resize handle */}
      <div className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-r-md" />

      {/* Dependency dot: left = blocked by (blue) */}
      {hasBlockedBy && (
        <div
          className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-[7px] h-[7px] rounded-full border-2 border-background pointer-events-none"
          style={{ backgroundColor: DEP_COLOR_BLOCKED }}
        />
      )}
      {/* Dependency dot: right = blocking (amber) */}
      {hasBlocking && (
        <div
          className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-[7px] h-[7px] rounded-full border-2 border-background pointer-events-none"
          style={{ backgroundColor: DEP_COLOR_BLOCKING }}
        />
      )}
    </div>
  )
}
