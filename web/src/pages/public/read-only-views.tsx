// =============================================================================
// READ-ONLY VIEWS for shared plot page
// Lightweight view components for public share links.
// Uses groupTasks() for dynamic grouping, shared constants for dimensions,
// and displays custom properties via ReadOnlyPropertyValue.
// =============================================================================

import { useMemo, useState, useRef, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { groupTasks, formatShortDate } from '@/components/plot-views/shared/utils'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
import { TASK_ROW_HEIGHT, GRID_VIEW, TIMELINE_VIEW, CALENDAR, DAYS_SHORT, GRID_COL_WIDTHS } from '@/constants/ui'
import { ReadOnlyPropertyValue } from './read-only-property-value'
import type { SharedTask, SharedArtifact, PropertyDefinition } from '@/types'

// =============================================================================
// SHARED TYPES & HELPERS
// =============================================================================

export interface ReadOnlyViewProps {
  tasks: SharedTask[]
  onTaskClick?: (task: SharedTask) => void
  propertyDefinitions: PropertyDefinition[]
  viewSettings: {
    groupBy: string
    compactMode: boolean
    properties: Record<string, boolean>
  }
  primaryPropertyId?: string
  visibleCustomProperties: PropertyDefinition[]
  artifacts?: SharedArtifact[]
}

/** CSS variable colors for calendar task bars */
const STATUS_BAR_COLORS: Record<string, string> = {
  done: 'var(--status-done)',
  in_progress: 'var(--status-doing)',
  review: 'var(--status-review)',
  todo: 'var(--status-todo)',
}

// =============================================================================
// VIEW INFO BAR — consistent top bar across all read-only layouts
// Left: task count + progress.  Right: view-specific controls (children).
// =============================================================================

export function ViewInfoBar({
  tasks,
  children,
}: {
  tasks: SharedTask[]
  children?: React.ReactNode
}) {
  const doneCount = tasks.filter(t => t.status === 'done').length
  const progress = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0

  return (
    <div className="view-infobar">
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground tabular-nums">
          {tasks.length} task{tasks.length !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-1.5">
          <div className="w-16 h-1.5 rounded-full bg-border overflow-hidden">
            <div
              className="h-full rounded-full bg-status-done transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {progress}%
          </span>
        </div>
      </div>
      {children && <div className="flex items-center gap-1">{children}</div>}
    </div>
  )
}

// =============================================================================
// LIST VIEW — uses groupTasks() with collapsible groups
// =============================================================================

export function ReadOnlyListView({
  tasks,
  onTaskClick,
  propertyDefinitions,
  viewSettings,
  primaryPropertyId,
  visibleCustomProperties,
}: ReadOnlyViewProps) {
  const groups = useMemo(() => {
    return groupTasks({
      tasks,
      groupBy: viewSettings.groupBy,
      propertyDefinitions,
      primaryPropertyId,
    })
  }, [tasks, viewSettings.groupBy, propertyDefinitions, primaryPropertyId])

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const toggleGroup = (id: string) => setCollapsed(prev => ({ ...prev, [id]: !prev[id] }))

  const showPriority = viewSettings.properties.priority !== false
  const showDueDate = viewSettings.properties.due_date !== false

  return (
    <div className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks} />
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 pb-8 space-y-3">
          {groups.map(group => {
          if (group.tasks.length === 0) return null
          const isCollapsed = collapsed[group.id]
          return (
            <div key={group.id} className="rounded-xl border border-border/40 bg-card/80 backdrop-blur-sm shadow-sm overflow-hidden">
              {/* Group header */}
              <button
                onClick={() => toggleGroup(group.id)}
                className="w-full flex items-center gap-3 px-3 py-2 hover:bg-card-hover transition-colors"
              >
                <ChevronRight
                  size={14}
                  className={cn(
                    'text-muted-foreground transition-transform duration-200',
                    !isCollapsed && 'rotate-90',
                  )}
                />
                {group.color && (
                  <div className="w-2.5 h-2.5 rounded-md flex-shrink-0" style={{ backgroundColor: group.color }} />
                )}
                <h3
                  className="text-[13px] font-semibold tracking-tight text-foreground"
                  style={group.color ? { color: group.color } : undefined}
                >{group.label}</h3>
                <span className="text-[11px] text-muted-foreground bg-muted/50 rounded-full px-1.5 py-0.5 tabular-nums">
                  {group.tasks.length}
                </span>
                {/* Per-group progress (computed by groupTasks) */}
                <div className="ml-auto flex items-center gap-2">
                  <div className="w-24 h-1.5 rounded-full bg-border/40 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full transition-all', !group.color && 'bg-status-done')}
                      style={{ width: `${group.progress}%`, ...(group.color ? { backgroundColor: group.color } : {}) }}
                    />
                  </div>
                  <span className="text-[10px] text-muted-foreground tabular-nums w-8 text-right">
                    {group.progress}%
                  </span>
                </div>
              </button>
              {/* Separator line */}
              <div className={cn(
                'h-px bg-border/40 mx-4 transition-opacity',
                isCollapsed ? 'opacity-0' : 'opacity-100',
              )} />
              {/* Collapsible content with grid-rows animation */}
              <div className={cn(
                'grid transition-[grid-template-rows] duration-200',
                isCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]',
              )}>
                <div className="overflow-hidden">
                  {group.tasks.map(task => {
                    const isDone = task.status === 'done'
                    return (
                      <button
                        key={task.id}
                        onClick={() => onTaskClick?.(task)}
                        className={cn(
                          'w-full text-left px-4 transition-colors flex items-center gap-2',
                          'border-b border-border/20 last:border-b-0',
                          'hover:bg-muted/30 cursor-pointer',
                          isDone && 'opacity-60',
                        )}
                        style={{ height: TASK_ROW_HEIGHT }}
                      >
                        <span className={cn('status-badge', getStatusConfig(task.status).badgeClass)}>
                          {getStatusConfig(task.status).label}
                        </span>
                        <span className={cn(
                          'text-[13px] text-foreground flex-1 truncate',
                          isDone && 'line-through text-muted-foreground',
                        )}>
                          {task.title}
                        </span>
                        {!viewSettings.compactMode && (
                          <>
                            {showPriority && task.priority && (
                              <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                            )}
                            {visibleCustomProperties.map(pd => {
                              const pv = task.properties?.[pd.id]
                              if (!pv) return null
                              return (
                                <span key={pd.id} className="flex-shrink-0">
                                  <ReadOnlyPropertyValue value={pv} definition={pd} />
                                </span>
                              )
                            })}
                            {showDueDate && task.due_date && (
                              <span className="text-xs text-muted-foreground flex-shrink-0">
                                {formatShortDate(task.due_date)}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      </ScrollArea>
    </div>
  )
}

// =============================================================================
// CALENDAR VIEW — uses shared CALENDAR constants
// =============================================================================

export function ReadOnlyCalendarView({
  tasks,
  onTaskClick,
}: ReadOnlyViewProps) {
  const realToday = new Date()

  // Find the best starting month — earliest task month, or current month
  const initialMonth = useMemo((): { year: number; month: number } => {
    let earliest: Date | null = null
    tasks.forEach(t => {
      if (t.due_date) {
        const d = new Date(t.due_date)
        if (!earliest || d < earliest) earliest = d
      }
    })
    if (earliest) return { year: (earliest as Date).getFullYear(), month: (earliest as Date).getMonth() }
    return { year: realToday.getFullYear(), month: realToday.getMonth() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks])

  const [year, setYear] = useState(initialMonth.year)
  const [month, setMonth] = useState(initialMonth.month)

  const { weeks } = useMemo(() => {
    const dim = new Date(year, month + 1, 0).getDate()
    const sd = new Date(year, month, 1).getDay()
    const totalSlots = Math.ceil((dim + sd) / 7) * 7
    const w: (number | null)[][] = []
    for (let i = 0; i < totalSlots; i += 7) {
      const week: (number | null)[] = []
      for (let j = 0; j < 7; j++) {
        const idx = i + j
        const day = idx - sd + 1
        week.push(day >= 1 && day <= dim ? day : null)
      }
      w.push(week)
    }
    return { weeks: w }
  }, [year, month])

  const tasksByDay = useMemo(() => {
    const map: Record<number, SharedTask[]> = {}
    tasks.forEach(task => {
      if (!task.due_date) return
      const d = new Date(task.due_date)
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate()
        if (!map[day]) map[day] = []
        map[day].push(task)
      }
    })
    return map
  }, [tasks, year, month])

  const monthName = new Date(year, month).toLocaleString('default', { month: 'long', year: 'numeric' })

  const goPrev = () => {
    if (month === 0) { setYear((y: number) => y - 1); setMonth(11) }
    else setMonth((m: number) => m - 1)
  }
  const goNext = () => {
    if (month === 11) { setYear((y: number) => y + 1); setMonth(0) }
    else setMonth((m: number) => m + 1)
  }
  const goToday = () => { setYear(realToday.getFullYear()); setMonth(realToday.getMonth()) }

  const isCurrentMonth = year === realToday.getFullYear() && month === realToday.getMonth()

  return (
    <div className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks}>
        <span className="text-xs font-medium text-foreground mr-2">{monthName}</span>
        <button
          onClick={goPrev}
          className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          onClick={goToday}
          className={cn(
            'px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
            isCurrentMonth ? 'text-muted-foreground/50' : 'text-muted-foreground hover:bg-muted'
          )}
          disabled={isCurrentMonth}
        >
          Today
        </button>
        <button
          onClick={goNext}
          className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
        >
          <ChevronRight size={16} />
        </button>
      </ViewInfoBar>

      <ScrollArea className="flex-1">
        <div className="p-4">
          <div className="view-content-box shadow-sm">
            {/* Day headers */}
            <div className="grid grid-cols-7 bg-card/80 backdrop-blur-sm border-b border-border">
              {DAYS_SHORT.map(d => (
                <div key={d} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center">
                  {d}
                </div>
              ))}
            </div>
            {/* Calendar days */}
            <div className="grid grid-cols-7">
              {weeks.flat().map((day, i) => {
                const dayTasks = day ? (tasksByDay[day] || []) : []
                const isToday = isCurrentMonth && day === realToday.getDate()
                return (
                  <div
                    key={i}
                    className={cn(
                      'p-2 border-b border-r border-border/40',
                      !day && 'bg-muted/10',
                    )}
                    style={{ minHeight: CALENDAR.DAY_CELL_HEIGHT }}
                  >
                    {day && (
                      <>
                        <span className={cn(
                          'text-xs',
                          isToday
                            ? 'inline-flex items-center justify-center w-6 h-6 rounded-full bg-primary text-primary-foreground font-semibold'
                            : 'text-muted-foreground'
                        )}>
                          {day}
                        </span>
                        <div className="space-y-0.5 mt-1">
                          {dayTasks.slice(0, CALENDAR.MAX_VISIBLE_TASKS).map(task => {
                            const statusColor = STATUS_BAR_COLORS[task.status] || STATUS_BAR_COLORS.todo
                            return (
                              <button
                                key={task.id}
                                onClick={() => onTaskClick?.(task)}
                                className="w-full text-left px-1.5 py-0.5 rounded text-[11px] leading-tight truncate hover:opacity-80 transition-opacity text-white font-medium"
                                style={{ backgroundColor: statusColor, height: CALENDAR.TASK_HEIGHT }}
                              >
                                {task.title}
                              </button>
                            )
                          })}
                          {dayTasks.length > CALENDAR.MAX_VISIBLE_TASKS && (
                            <span className="text-[10px] text-muted-foreground px-1">
                              +{dayTasks.length - CALENDAR.MAX_VISIBLE_TASKS} more
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}

// =============================================================================
// TIMELINE VIEW — Read-only Gantt chart, uses groupTasks() and TIMELINE_VIEW constants
// =============================================================================

// Read-only Gantt dimensions from shared constants
const GANTT = {
  DAY_WIDTH: TIMELINE_VIEW.DAY_WIDTH,
  HEADER_HEIGHT: TIMELINE_VIEW.GANTT_HEADER_HEIGHT,
  LEFT_WIDTH: TIMELINE_VIEW.LEFT_PANEL_WIDTH,
  DEFAULT_SPAN: TIMELINE_VIEW.DEFAULT_SPAN,
  DAYS_BEFORE: TIMELINE_VIEW.DAYS_BEFORE,
  DAYS_TO_SHOW: TIMELINE_VIEW.DAYS_TO_SHOW,
  NAV_STEP: TIMELINE_VIEW.NAV_STEP,
} as const

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

function ganttDaysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcB - utcA) / 86_400_000)
}

function parseDateLocal(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function ReadOnlyTimelineView({
  tasks,
  onTaskClick,
  propertyDefinitions,
  viewSettings,
  primaryPropertyId,
}: ReadOnlyViewProps) {
  const [navOffset, setNavOffset] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  const ROW_H = TIMELINE_VIEW.ROW_HEIGHT

  const groups = useMemo(() => {
    return groupTasks({
      tasks,
      groupBy: viewSettings.groupBy,
      propertyDefinitions,
      primaryPropertyId,
    })
  }, [tasks, viewSettings.groupBy, propertyDefinitions, primaryPropertyId])

  const today = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  // Anchor: earliest due date or today
  const anchor = useMemo(() => {
    let earliest: Date | null = null
    tasks.forEach(t => {
      if (t.due_date) {
        const d = parseDateLocal(t.due_date)
        if (!earliest || d < earliest) earliest = d
      }
    })
    return earliest || today
  }, [tasks, today])

  const viewStartDate = useMemo(() => {
    const d = new Date(today)
    d.setDate(d.getDate() - GANTT.DAYS_BEFORE + navOffset)
    d.setHours(0, 0, 0, 0)
    return d
  }, [today, navOffset])

  const viewStartDay = useMemo(
    () => ganttDaysBetween(anchor, viewStartDate),
    [anchor, viewStartDate],
  )

  // Day info array
  const days = useMemo(() => {
    return Array.from({ length: GANTT.DAYS_TO_SHOW }, (_, i) => {
      const date = new Date(viewStartDate)
      date.setDate(date.getDate() + i)
      date.setHours(0, 0, 0, 0)
      return {
        date,
        isToday: date.getTime() === today.getTime(),
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
        dayNum: date.getDate(),
        dayLetter: DAY_LETTERS[date.getDay()],
        isFirstOfMonth: date.getDate() === 1,
      }
    })
  }, [viewStartDate, today])

  const totalWidth = GANTT.DAYS_TO_SHOW * GANTT.DAY_WIDTH

  // Month header spans
  const monthSpans = useMemo(() => {
    const spans: { label: string; days: number }[] = []
    let curMonth = ''
    let count = 0
    for (const day of days) {
      const m = day.date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      if (m !== curMonth) {
        if (curMonth) spans.push({ label: curMonth, days: count })
        curMonth = m
        count = 1
      } else {
        count++
      }
    }
    if (curMonth) spans.push({ label: curMonth, days: count })
    return spans
  }, [days])

  // Today line
  const todayPos = useMemo(() => {
    const px = (ganttDaysBetween(anchor, today) - viewStartDay) * GANTT.DAY_WIDTH
    if (px < 0 || px > totalWidth) return null
    return px
  }, [anchor, today, viewStartDay, totalWidth])

  // Task bar position
  const getTaskBar = useCallback((task: SharedTask): { left: number; width: number } | null => {
    if (!task.due_date) return null
    const due = parseDateLocal(task.due_date)
    const endDay = ganttDaysBetween(anchor, due)
    const startDay = endDay - GANTT.DEFAULT_SPAN
    return {
      left: (startDay - viewStartDay) * GANTT.DAY_WIDTH,
      width: Math.max(GANTT.DAY_WIDTH, GANTT.DEFAULT_SPAN * GANTT.DAY_WIDTH),
    }
  }, [anchor, viewStartDay])

  const scrollToToday = useCallback(() => {
    setNavOffset(0)
    setTimeout(() => {
      const vp = containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
      if (vp) vp.scrollLeft = Math.max(0, GANTT.DAYS_BEFORE * GANTT.DAY_WIDTH - 200)
    }, 80)
  }, [])

  return (
    <div ref={containerRef} className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks}>
        <button
          onClick={() => setNavOffset(o => o - GANTT.NAV_STEP)}
          className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          onClick={scrollToToday}
          className="px-2.5 py-1 rounded-md text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
        >
          Today
        </button>
        <button
          onClick={() => setNavOffset(o => o + GANTT.NAV_STEP)}
          className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
        >
          <ChevronRight size={14} />
        </button>
      </ViewInfoBar>

      {/* Gantt chart */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4">
        <div className="view-content-box">
        <div className="flex min-w-max">
          {/* ── Left Panel (sticky) ── */}
          <div
            className="flex-shrink-0 bg-background sticky left-0 z-20 relative"
            style={{ width: GANTT.LEFT_WIDTH }}
          >
            {/* Left header */}
            <div
              className="sticky top-0 z-20 border-b border-border border-r bg-card flex items-end px-4 pb-1.5"
              style={{ height: GANTT.HEADER_HEIGHT }}
            >
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Tasks</span>
            </div>

            {/* Left rows */}
            <div className="border-r border-border">
              {groups.map(group => {
                if (group.tasks.length === 0) return null
                return (
                  <div key={group.id}>
                    {/* Group header */}
                    <div
                      className="flex items-center gap-2 px-4 border-b border-border bg-card/80 backdrop-blur-sm overflow-hidden"
                      style={{ height: ROW_H }}
                    >
                      {group.color && (
                        <div className="w-2.5 h-2.5 rounded-md flex-shrink-0" style={{ backgroundColor: group.color }} />
                      )}
                      <span className="text-[13px] font-semibold text-foreground truncate">{group.label}</span>
                      <span className="text-[11px] text-muted-foreground bg-muted/50 rounded-full px-1.5 py-0.5 tabular-nums flex-shrink-0">{group.tasks.length}</span>
                    </div>
                    {/* Task rows */}
                    {group.tasks.map(task => {
                      const isDone = task.status === 'done'
                      return (
                        <div
                          key={task.id}
                          onClick={() => onTaskClick?.(task)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTaskClick?.(task) } }}
                          tabIndex={0}
                          role="button"
                          className={cn(
                            'w-full flex items-center gap-2 px-3 border-b border-border/30 hover:bg-card-hover cursor-pointer overflow-hidden',
                            isDone && 'task-done',
                          )}
                          style={{ height: ROW_H }}
                        >
                          <span className={cn('status-badge', getStatusConfig(task.status).badgeClass)}>
                            {getStatusConfig(task.status).label}
                          </span>
                          <span className={cn(
                            'task-title truncate flex-1 min-w-0',
                            isDone && 'task-title-done',
                          )}>
                            {task.title}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>

          {/* ── Right Panel: Day Grid ── */}
          <div className="flex-1 relative" style={{ minWidth: totalWidth }}>
            {/* Header */}
            <div className="sticky top-0 z-10">
              {/* Month row */}
              <div className="flex border-b border-border/50 bg-card" style={{ height: 24 }}>
                {monthSpans.map((span, i) => (
                  <div
                    key={i}
                    style={{ width: span.days * GANTT.DAY_WIDTH }}
                    className="flex items-center px-2 text-[10px] font-medium text-foreground border-r border-border/30 last:border-r-0 truncate"
                  >
                    {span.label}
                  </div>
                ))}
              </div>
              {/* Day row */}
              <div className="flex border-b border-border bg-card" style={{ height: 28 }}>
                {days.map((day, i) => (
                  <div
                    key={i}
                    style={{ width: GANTT.DAY_WIDTH }}
                    className={cn(
                      'flex flex-col items-center justify-center border-r border-border/20',
                      day.isWeekend && 'bg-muted/40',
                      day.isToday && 'bg-primary/15',
                      day.isFirstOfMonth && 'border-l border-l-border/60',
                    )}
                  >
                    <span className={cn(
                      'text-[8px] leading-none',
                      day.isToday ? 'text-primary font-semibold' : day.isWeekend ? 'text-muted-foreground/50' : 'text-muted-foreground/70',
                    )}>
                      {day.dayLetter}
                    </span>
                    <span className={cn(
                      'text-[10px] leading-none mt-0.5',
                      day.isToday ? 'text-primary font-bold' : day.isWeekend ? 'text-muted-foreground/50' : 'text-muted-foreground',
                    )}>
                      {day.dayNum}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Grid body */}
            <div className="relative">
              {/* Today line */}
              {todayPos !== null && (
                <div
                  className="absolute top-0 bottom-0 w-px bg-primary/60 z-[5] pointer-events-none"
                  style={{ left: todayPos }}
                />
              )}

              {groups.map(group => {
                if (group.tasks.length === 0) return null
                return (
                  <div key={group.id}>
                    {/* Group header row background */}
                    <div style={{ height: ROW_H, width: totalWidth }} className="border-b border-border overflow-hidden">
                      <div className="flex h-full">
                        {days.map((day, i) => (
                          <div
                            key={i}
                            style={{ width: GANTT.DAY_WIDTH }}
                            className={cn(
                              'border-r border-border/10',
                              day.isWeekend && 'bg-muted/20',
                              day.isFirstOfMonth && 'border-l border-l-border/30',
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Task rows */}
                    {group.tasks.map(task => {
                      const bar = getTaskBar(task)
                      const isDone = task.status === 'done'
                      const isReview = task.status === 'review'
                      const isInProgress = task.status === 'in_progress'

                      const barBaseColor = group.color || 'var(--status-doing)'
                      const barColor = isDone
                        ? 'var(--muted-foreground)'
                        : isReview
                          ? 'var(--status-review)'
                          : isInProgress
                            ? barBaseColor
                            : `${barBaseColor}80`

                      return (
                        <div
                          key={task.id}
                          style={{ height: ROW_H, width: totalWidth }}
                          className="relative border-b border-border/30 overflow-hidden"
                        >
                          {/* Cell backgrounds */}
                          <div className="flex h-full">
                            {days.map((day, i) => (
                              <div
                                key={i}
                                style={{ width: GANTT.DAY_WIDTH }}
                                className={cn(
                                  'border-r border-border/5',
                                  day.isWeekend && 'bg-muted/10',
                                  day.isFirstOfMonth && 'border-l border-l-border/20',
                                )}
                              />
                            ))}
                          </div>

                          {/* Task bar */}
                          {bar && (
                            <div
                              className={cn(
                                'absolute top-1/2 -translate-y-1/2 h-6 rounded-sm cursor-pointer',
                                'hover:brightness-110 hover:shadow-sm transition-all',
                                isDone && 'task-done',
                              )}
                              style={{
                                left: bar.left,
                                width: bar.width,
                                backgroundColor: barColor,
                              }}
                              onClick={() => onTaskClick?.(task)}
                              title={task.title}
                            >
                              <div className="h-full flex items-center px-2 overflow-hidden pointer-events-none">
                                <span className="text-[10px] text-white truncate font-medium">{task.title}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
        </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}

// =============================================================================
// GRID VIEW — dynamic columns from property visibility + definitions
// =============================================================================

const SYS_COL_WIDTH: Record<string, number> = { ...GRID_COL_WIDTHS.system }
const TYPE_COL_WIDTH: Record<string, number> = { ...GRID_COL_WIDTHS.type }
const TITLE_WIDTH = GRID_VIEW.TITLE_DEFAULT_WIDTH

interface GridColumn {
  id: string
  label: string
  width: number
  type: 'system' | 'custom'
  systemKey?: string
  propertyDef?: PropertyDefinition
}

/** Renders a system column cell value */
function renderSystemCell(task: SharedTask, systemKey: string) {
  switch (systemKey) {
    case 'status': {
      const cfg = getStatusConfig(task.status)
      return (
        <span className={cn('status-badge', cfg.badgeClass)}>{cfg.label}</span>
      )
    }
    case 'priority': {
      if (!task.priority) return <span className="text-xs text-muted-foreground/50">—</span>
      const cfg = getPriorityConfig(task.priority)
      return (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn('priority-dot', `priority-dot-${task.priority}`)} />
          <span className="capitalize">{cfg?.label || task.priority}</span>
        </span>
      )
    }
    case 'due_date':
      return (
        <span className="text-xs text-muted-foreground">
          {task.due_date ? formatShortDate(task.due_date) : ''}
        </span>
      )
    default:
      return null
  }
}

export function ReadOnlyGridView({
  tasks,
  onTaskClick,
  viewSettings,
  visibleCustomProperties,
}: ReadOnlyViewProps) {
  // Build columns from visibility settings
  const columns = useMemo(() => {
    const cols: GridColumn[] = []

    // System columns (ordered)
    const systemCols: { key: string; label: string }[] = [
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'due_date', label: 'Due' },
    ]

    for (const sys of systemCols) {
      if (viewSettings.properties[sys.key] !== false) {
        cols.push({
          id: sys.key,
          label: sys.label,
          width: SYS_COL_WIDTH[sys.key] || 120,
          type: 'system',
          systemKey: sys.key,
        })
      }
    }

    // Custom property columns
    for (const pd of visibleCustomProperties) {
      cols.push({
        id: `prop:${pd.id}`,
        label: pd.name,
        width: TYPE_COL_WIDTH[pd.property_type] || 128,
        type: 'custom',
        propertyDef: pd,
      })
    }

    return cols
  }, [viewSettings.properties, visibleCustomProperties])

  const ROW_H = GRID_VIEW.ROW_HEIGHT
  const HEADER_H = GRID_VIEW.HEADER_HEIGHT
  const totalTableWidth = TITLE_WIDTH + columns.reduce((sum, col) => sum + col.width, 0)

  return (
    <div className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks}>
        <span className="text-xs text-muted-foreground tabular-nums">
          {columns.length} field{columns.length !== 1 ? 's' : ''}
        </span>
      </ViewInfoBar>

      {/* Table */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4">
          <div
            className="view-content-box"
            style={{ minWidth: Math.max(900, totalTableWidth) }}
          >
            {/* Header */}
            <div
              className="flex items-stretch bg-card/80 backdrop-blur-sm border-b border-border sticky top-0 z-10 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              style={{ height: HEADER_H }}
            >
              <div
                className="flex-shrink-0 flex items-center px-4 border-r border-border overflow-hidden truncate"
                style={{ width: TITLE_WIDTH }}
              >
                Task
              </div>
              {columns.map((col, i) => (
                <div
                  key={col.id}
                  className={cn(
                    'flex-shrink-0 flex items-center px-3 overflow-hidden truncate',
                    i < columns.length - 1 && 'border-r border-border',
                  )}
                  style={{ width: col.width }}
                >
                  {col.label}
                </div>
              ))}
            </div>
            {/* Rows */}
            {tasks.map((task, rowIndex) => {
              const isDone = task.status === 'done'
              return (
                <div
                  key={task.id}
                  onClick={() => onTaskClick?.(task)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTaskClick?.(task) } }}
                  tabIndex={0}
                  role="button"
                  className={cn(
                    'flex items-stretch border-b border-border/40 last:border-b-0 cursor-pointer transition-colors',
                    'hover:bg-muted/30',
                    rowIndex % 2 === 1 && 'bg-muted/20',
                    isDone && 'opacity-60',
                  )}
                  style={{ height: ROW_H }}
                >
                  <div
                    className="flex-shrink-0 flex items-center px-4 min-w-0 border-r border-border"
                    style={{ width: TITLE_WIDTH }}
                  >
                    <span className={cn(
                      'text-[13px] text-foreground truncate block',
                      isDone && 'line-through text-muted-foreground',
                    )}>
                      {task.title}
                    </span>
                  </div>
                  {columns.map((col, i) => (
                    <div
                      key={col.id}
                      className={cn(
                        'flex-shrink-0 flex items-center px-3 overflow-hidden',
                        i < columns.length - 1 && 'border-r border-border',
                      )}
                      style={{ width: col.width }}
                    >
                      {col.type === 'system' ? (
                        renderSystemCell(task, col.systemKey!)
                      ) : col.propertyDef ? (
                        <ReadOnlyPropertyValue
                          value={task.properties?.[col.propertyDef.id]}
                          definition={col.propertyDef}
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}
