// =============================================================================
// READ-ONLY VIEWS for shared plot page
// Lightweight view components for public share links
// =============================================================================

import { useMemo, useState, useRef, useCallback, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { SharedTask } from '@/types'

// =============================================================================
// SHARED TYPES & HELPERS
// =============================================================================

export interface ReadOnlyViewProps {
  tasks: SharedTask[]
  onTaskClick: (task: SharedTask) => void
}

function getStatusDotClass(status: string): string {
  switch (status) {
    case 'in_progress': return 'status-dot status-dot-doing'
    case 'done': return 'status-dot status-dot-done'
    case 'review': return 'status-dot status-dot-review'
    default: return 'status-dot status-dot-todo'
  }
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// =============================================================================
// LIST VIEW
// =============================================================================

const STATUS_GROUPS = [
  { value: 'todo', label: 'To Do', color: 'var(--status-todo)' },
  { value: 'in_progress', label: 'Doing', color: 'var(--status-doing)' },
  { value: 'review', label: 'Review', color: 'var(--status-review)' },
  { value: 'done', label: 'Done', color: 'var(--status-done)' },
]

export function ReadOnlyListView({ tasks, onTaskClick }: ReadOnlyViewProps) {
  const tasksByStatus = useMemo(() => {
    const grouped: Record<string, SharedTask[]> = {}
    STATUS_GROUPS.forEach(g => { grouped[g.value] = tasks.filter(c => c.status === g.value) })
    return grouped
  }, [tasks])

  return (
    <ScrollArea className="h-full">
      <div className="p-4 pb-8 space-y-4">
        {STATUS_GROUPS.map(group => {
          const groupTasks = tasksByStatus[group.value] || []
          if (groupTasks.length === 0) return null
          return (
            <div key={group.value} className="rounded-lg border border-border/50 bg-card overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border/30">
                <div className="color-dot-lg" style={{ backgroundColor: group.color }} />
                <h3 className="text-sm font-medium text-foreground">{group.label}</h3>
                <span className="text-xs text-muted-foreground">{groupTasks.length}</span>
              </div>
              <div>
                {groupTasks.map(task => {
                  const isDone = task.status === 'done'
                  return (
                    <button
                      key={task.id}
                      onClick={() => onTaskClick(task)}
                      className={cn(
                        'w-full text-left px-3 py-2 transition-colors flex items-center gap-2 border-b border-border/30 last:border-b-0',
                        'hover:bg-muted/40 cursor-pointer',
                        isDone && 'task-done'
                      )}
                    >
                      <div className={getStatusDotClass(task.status)} />
                      <span className={cn(
                        'task-title flex-1 truncate',
                        isDone && 'task-title-done'
                      )}>
                        {task.title}
                      </span>
                      {task.due_date && (
                        <span className="text-xs text-muted-foreground flex-shrink-0">
                          {formatShortDate(task.due_date)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </ScrollArea>
  )
}

// =============================================================================
// CALENDAR VIEW
// =============================================================================

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function ReadOnlyCalendarView({ tasks, onTaskClick }: ReadOnlyViewProps) {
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

  // Task count for current month
  const monthTaskCount = useMemo(() => {
    return Object.values(tasksByDay).reduce((sum, arr) => sum + arr.length, 0)
  }, [tasksByDay])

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
      {/* Header with navigation */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-medium text-foreground">{monthName}</h3>
          <span className="text-xs text-muted-foreground">{monthTaskCount} tasks</span>
        </div>
        <div className="flex items-center gap-1">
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
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-5 pb-8">
          <div className="border border-border rounded-lg overflow-hidden">
            {/* Day headers */}
            <div className="grid grid-cols-7 bg-card border-b border-border">
              {DAYS_SHORT.map(d => (
                <div key={d} className="px-3 py-2.5 text-xs font-medium text-muted-foreground text-center">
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
                      'min-h-[100px] p-2 border-b border-r border-border/50',
                      !day && 'bg-muted/10'
                    )}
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
                          {dayTasks.slice(0, 3).map(task => {
                            const statusColor = task.status === 'done' ? 'var(--status-done)' : task.status === 'in_progress' ? 'var(--status-doing)' : task.status === 'review' ? 'var(--status-review)' : 'var(--status-todo)'
                            return (
                              <button
                                key={task.id}
                                onClick={() => onTaskClick(task)}
                                className="w-full text-left px-1.5 py-0.5 rounded text-[11px] leading-tight truncate hover:opacity-80 transition-opacity text-white font-medium"
                                style={{ backgroundColor: statusColor }}
                              >
                                {task.title}
                              </button>
                            )
                          })}
                          {dayTasks.length > 3 && (
                            <span className="text-[10px] text-muted-foreground px-1">
                              +{dayTasks.length - 3} more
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
// TIMELINE VIEW — Read-only Gantt chart
// Mirrors the authenticated timeline: left task panel + day-level grid with
// task bars, month headers, today line, and navigation.
// =============================================================================

const GANTT = {
  DAY_WIDTH: 36,
  ROW_HEIGHT: 36,
  HEADER_HEIGHT: 52,
  LEFT_WIDTH: 240,
  DEFAULT_SPAN: 7,   // days before due date for bar width
  DAYS_BEFORE: 14,   // days before today visible initially
  DAYS_TO_SHOW: 120, // total day columns
  NAV_STEP: 30,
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

const TIMELINE_GROUPS = [
  { value: 'todo', label: 'To Do', color: 'var(--status-todo)' },
  { value: 'in_progress', label: 'Doing', color: 'var(--status-doing)' },
  { value: 'review', label: 'Review', color: 'var(--status-review)' },
  { value: 'done', label: 'Done', color: 'var(--status-done)' },
]

export function ReadOnlyTimelineView({ tasks, onTaskClick }: ReadOnlyViewProps) {
  const [navOffset, setNavOffset] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const scrolledRef = useRef(false)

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

  // Group tasks by status
  const tasksByGroup = useMemo(() => {
    const grouped: Record<string, SharedTask[]> = {}
    TIMELINE_GROUPS.forEach(g => { grouped[g.value] = tasks.filter(c => c.status === g.value) })
    return grouped
  }, [tasks])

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

  // Scroll to today on mount
  useEffect(() => {
    if (scrolledRef.current) return
    const id = setTimeout(() => {
      const vp = containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
      if (vp) {
        vp.scrollLeft = Math.max(0, GANTT.DAYS_BEFORE * GANTT.DAY_WIDTH - 200)
        scrolledRef.current = true
      }
    }, 80)
    return () => clearTimeout(id)
  }, [])

  const scrollToToday = useCallback(() => {
    setNavOffset(0)
    setTimeout(() => {
      const vp = containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
      if (vp) vp.scrollLeft = Math.max(0, GANTT.DAYS_BEFORE * GANTT.DAY_WIDTH - 200)
    }, 80)
  }, [])

  return (
    <div ref={containerRef} className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-1">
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
        </div>
        <span className="text-xs text-muted-foreground">{tasks.length} tasks</span>
      </div>

      {/* Gantt chart */}
      <ScrollArea className="flex-1 min-h-0">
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
              {TIMELINE_GROUPS.map(group => {
                const groupTasks = tasksByGroup[group.value] || []
                if (groupTasks.length === 0) return null
                return (
                  <div key={group.value}>
                    {/* Group header */}
                    <div
                      className="flex items-center gap-2 px-4 border-b border-border bg-card"
                      style={{ height: GANTT.ROW_HEIGHT }}
                    >
                      <div className="color-dot" style={{ backgroundColor: group.color }} />
                      <span className="group-label truncate">{group.label}</span>
                      <span className="text-xs text-muted-foreground flex-shrink-0">{groupTasks.length}</span>
                    </div>
                    {/* Task rows */}
                    {groupTasks.map(task => {
                      const isDone = task.status === 'done'
                      return (
                        <button
                          key={task.id}
                          onClick={() => onTaskClick(task)}
                          className={cn(
                            'w-full flex items-center gap-2 px-3 border-b border-border/30 hover:bg-card-hover cursor-pointer text-left',
                            isDone && 'task-done',
                          )}
                          style={{ height: GANTT.ROW_HEIGHT }}
                        >
                          <div className={getStatusDotClass(task.status)} />
                          <span className={cn(
                            'task-title truncate flex-1 min-w-0',
                            isDone && 'task-title-done',
                          )}>
                            {task.title}
                          </span>
                        </button>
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

              {TIMELINE_GROUPS.map(group => {
                const groupTasks = tasksByGroup[group.value] || []
                if (groupTasks.length === 0) return null
                return (
                  <div key={group.value}>
                    {/* Group header row background */}
                    <div style={{ height: GANTT.ROW_HEIGHT, width: totalWidth }} className="border-b border-border">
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
                    {groupTasks.map(task => {
                      const bar = getTaskBar(task)
                      const isDone = task.status === 'done'
                      const isReview = task.status === 'review'
                      const isInProgress = task.status === 'in_progress'

                      const barColor = isDone
                        ? 'var(--muted-foreground)'
                        : isReview
                          ? 'var(--status-review)'
                          : isInProgress
                            ? group.color
                            : `${group.color}80`

                      return (
                        <div
                          key={task.id}
                          style={{ height: GANTT.ROW_HEIGHT, width: totalWidth }}
                          className="relative border-b border-border/30"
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
                              onClick={() => onTaskClick(task)}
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
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}

// =============================================================================
// GRID VIEW
// =============================================================================

export function ReadOnlyGridView({ tasks, onTaskClick }: ReadOnlyViewProps) {
  return (
    <ScrollArea className="h-full">
      <div className="pb-8 min-w-[800px]">
        {/* Header */}
        <div className="flex items-center bg-card border-b border-border sticky top-0 z-10 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <div className="flex-1 py-2.5 px-4">Task</div>
          <div className="w-28 py-2.5 px-3">Status</div>
          <div className="w-28 py-2.5 px-3">Priority</div>
          <div className="w-28 py-2.5 px-3">Due</div>
        </div>
        {/* Rows */}
        {tasks.map(task => {
          const isDone = task.status === 'done'
          return (
            <div
              key={task.id}
              onClick={() => onTaskClick(task)}
              className="flex items-center border-b border-border/50 hover:bg-muted/40 cursor-pointer transition-colors"
            >
              <div className="flex-1 py-2.5 px-4 min-w-0">
                <span className={cn(
                  'task-title truncate block',
                  isDone && 'task-title-done'
                )}>
                  {task.title}
                </span>
              </div>
              <div className="w-28 py-2.5 px-3">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className={getStatusDotClass(task.status)} />
                  <span className="capitalize">{task.status.replace('_', ' ')}</span>
                </span>
              </div>
              <div className="w-28 py-2.5 px-3">
                {task.priority ? (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                    <span className="capitalize">{task.priority}</span>
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground/50">—</span>
                )}
              </div>
              <div className="w-28 py-2.5 px-3 text-xs text-muted-foreground">
                {task.due_date ? formatShortDate(task.due_date) : ''}
              </div>
            </div>
          )
        })}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
