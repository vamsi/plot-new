// =============================================================================
// TIMELINE GRID — Day columns, today line, and task bars (zoom-aware)
// =============================================================================

import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import type { DayInfo, DragState, ZoomLevel } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import { taskToDayRange, dayRangeToPixels } from './timeline-utils'
import type { MonthDivider } from './timeline-utils'
import type { Task } from '@/types'
import type { TaskGroup } from '../shared'
import { TimelineBar } from './timeline-bar'
import { DependencyArrows } from './dependency-arrows'

interface TimelineGridProps {
  groups: TaskGroup[]
  tasks: Task[]
  days: DayInfo[]
  anchor: Date
  viewStartDay: number
  dragState: DragState | null
  todayPos: number | null
  onBarMouseDown: (taskId: string, e: React.MouseEvent) => void
  zoom: ZoomLevel
  dayWidth: number
  monthDividers: MonthDivider[]
  hoveredTaskId: string | null
  onTaskHover: (id: string | null) => void
}

/** Whether this zoom uses per-cell rendering vs absolute dividers. */
function useCellGrid(zoom: ZoomLevel): boolean {
  return zoom === 'week' || zoom === 'month'
}

export function TimelineGrid({
  groups,
  tasks,
  days,
  anchor,
  viewStartDay,
  dragState,
  todayPos,
  onBarMouseDown,
  zoom,
  dayWidth,
  monthDividers,
  hoveredTaskId,
  onTaskHover,
}: TimelineGridProps) {
  const { rowHeight } = TIMELINE_CONFIG
  const cellGrid = useCellGrid(zoom)
  const totalWidth = days.length * dayWidth
  const isNoneGrouping = groups.length === 1 && groups[0].id === '__all__'

  // Pre-compute which tasks have dependencies (for dot indicators)
  const depInfo = useMemo(() => {
    const hasBlockedBy = new Set<string>()
    const hasBlocking = new Set<string>()
    for (const task of tasks) {
      if (task.blocked_by && task.blocked_by.length > 0) {
        hasBlockedBy.add(task.id)
      }
      if (task.blocking && task.blocking.length > 0) {
        hasBlocking.add(task.id)
      }
    }
    return { hasBlockedBy, hasBlocking }
  }, [tasks])

  /** Render cell background for a row */
  const renderCells = (isHeader: boolean) => {
    if (!cellGrid) return null
    return (
      <div className="flex h-full">
        {days.map((day, i) => (
          <div
            key={i}
            style={{ width: dayWidth }}
            className={cn(
              isHeader ? 'border-r border-border/10' : 'border-r border-border/5',
              day.isWeekend && (isHeader ? 'bg-muted/20' : 'bg-muted/10'),
              day.isFirstOfMonth && (isHeader ? 'border-l border-l-border/30' : 'border-l border-l-border/20'),
            )}
          />
        ))}
      </div>
    )
  }

  /** Render task rows for a group */
  const renderTaskRows = (groupTasks: TaskGroup['tasks'], groupColor?: string) => {
    return groupTasks.map(task => {
      const range = taskToDayRange(task, anchor)
      if (!range) {
        return (
          <div
            key={task.id}
            style={{ height: rowHeight, width: totalWidth }}
            className="relative border-b border-border/30"
          >
            {renderCells(false)}
          </div>
        )
      }

      // Compute pixel position
      let { left, width } = dayRangeToPixels(range, viewStartDay, dayWidth)

      // Apply drag offset if this task is being dragged
      const isDragging = dragState?.taskId === task.id
      if (isDragging && dragState) {
        const delta = dragState.deltaDays
        if (dragState.type === 'move') {
          left += delta * dayWidth
        } else if (dragState.type === 'resize-left') {
          const shift = Math.min(delta, range.endDay - range.startDay - 1)
          left += shift * dayWidth
          width = Math.max(dayWidth, width - shift * dayWidth)
        } else {
          // resize-right
          const extra = Math.max(delta, -(range.endDay - range.startDay - 1))
          width = Math.max(dayWidth, width + extra * dayWidth)
        }
      }

      // Suppress hover during drag operations
      const suppressHover = !!dragState

      return (
        <div
          key={task.id}
          style={{ height: rowHeight, width: totalWidth }}
          className="relative border-b border-border/30"
        >
          {renderCells(false)}

          <TimelineBar
            task={task}
            groupColor={groupColor || 'var(--primary)'}
            left={left}
            width={width}
            isDragging={!!isDragging}
            onMouseDown={e => onBarMouseDown(task.id, e)}
            dayWidth={dayWidth}
            onMouseEnter={suppressHover ? undefined : () => onTaskHover(task.id)}
            onMouseLeave={suppressHover ? undefined : () => onTaskHover(null)}
            hasBlockedBy={depInfo.hasBlockedBy.has(task.id)}
            hasBlocking={depInfo.hasBlocking.has(task.id)}
          />
        </div>
      )
    })
  }

  return (
    <div className="relative">
      {/* Today line */}
      {todayPos !== null && (
        <>
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-primary/70 z-[5] pointer-events-none"
            style={{ left: todayPos }}
          />
          <div
            className="absolute top-0 w-2 h-2 rounded-full bg-primary z-[6] pointer-events-none -translate-x-[3px]"
            style={{ left: todayPos }}
          />
        </>
      )}

      {/* Month divider lines (quarter/year zoom only) */}
      {!cellGrid && monthDividers.map((d, i) => (
        <div
          key={i}
          className="absolute top-0 bottom-0 w-px bg-border/30 pointer-events-none"
          style={{ left: d.px }}
        />
      ))}

      {/* Dependency arrows overlay — show-on-demand */}
      <DependencyArrows
        groups={groups}
        tasks={tasks}
        anchor={anchor}
        viewStartDay={viewStartDay}
        dayWidth={dayWidth}
        hoveredTaskId={dragState ? null : hoveredTaskId}
      />

      {isNoneGrouping ? (
        // Flat — no group headers, just task rows
        renderTaskRows(groups[0].tasks, groups[0].color)
      ) : (
        groups.map(group => (
          <div key={group.id}>
            {/* Group header background */}
            <div
              style={{
                height: rowHeight,
                width: totalWidth,
                backgroundColor: group.color ? `${group.color}0D` : undefined,
              }}
              className="border-b border-border"
            >
              {renderCells(true)}
            </div>

            {/* Task rows */}
            {renderTaskRows(group.tasks, group.color)}
          </div>
        ))
      )}
    </div>
  )
}
