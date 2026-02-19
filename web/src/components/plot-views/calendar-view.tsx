// =============================================================================
// CALENDAR VIEW
// Month calendar with draggable task pills and date-based organization.
// =============================================================================

import { useState, useMemo, useEffect } from 'react'
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon, ChevronRightIcon, FlagIcon, DollarIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { CALENDAR, DAYS_SHORT, MONTHS } from '@/constants'
import type { Task, Phase } from '@/types'

import {
  type LayoutProps,
  formatBudget,
  formatDateKey,
  toISODateString,
  getStatusConfig,
  getStatusCSSColor,
  getPriorityConfig,
} from './shared'

// =============================================================================
// DRAGGABLE TASK PILL
// Compact pill shown in calendar cells
// =============================================================================

interface TaskPillProps {
  task: Task
  phaseColor: string
  onClick: () => void
}

function DraggableTaskPill({ task, phaseColor, onClick }: TaskPillProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  const isDone = task.is_done

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, height: CALENDAR.TASK_HEIGHT, borderLeftColor: getStatusCSSColor(task.status) }}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      tabIndex={0}
      className={cn(
        'flex items-center gap-1.5 px-2 rounded cursor-grab transition-all focus-ring',
        'hover:bg-card-hover border border-transparent border-l-2 hover:border-border hover:border-l-2',
        isDone && 'task-done',
        isDragging && 'opacity-50 cursor-grabbing'
      )}
    >
      <div
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ backgroundColor: phaseColor }}
      />
      <span className={cn(
        'task-title truncate',
        isDone && 'task-title-done'
      )}>
        {task.title}
      </span>
    </div>
  )
}

// =============================================================================
// TASK PILL OVERLAY
// Drag preview shown while dragging
// =============================================================================

function TaskPillOverlay({ task, phaseColor }: { task: Task; phaseColor: string }) {
  const isDone = task.is_done

  return (
    <div
      style={{ height: CALENDAR.TASK_HEIGHT }}
      className={cn(
        'flex items-center gap-1.5 px-2 drag-overlay',
        isDone && 'task-done'
      )}
    >
      <div
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ backgroundColor: phaseColor }}
      />
      <span className={cn(
        'task-title truncate',
        isDone && 'task-title-done'
      )}>
        {task.title}
      </span>
    </div>
  )
}

// =============================================================================
// DROPPABLE DAY CELL
// Individual calendar day that accepts dropped tasks
// =============================================================================

interface DayCellProps {
  date: Date
  day: number
  isCurrentMonth: boolean
  isToday: boolean
  isWeekend: boolean
  isSelected: boolean
  isLastColumn: boolean
  isLastRow: boolean
  tasks: Task[]
  getPhaseColor: (phaseId?: string) => string
  onDateClick: () => void
  onTaskClick: (taskId: string) => void
}

function DroppableDayCell({
  date,
  day,
  isCurrentMonth,
  isToday,
  isWeekend,
  isSelected,
  isLastColumn,
  isLastRow,
  tasks,
  getPhaseColor,
  onDateClick,
  onTaskClick,
}: DayCellProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: formatDateKey(date),
    data: { date },
  })

  return (
    <div
      ref={setNodeRef}
      onClick={onDateClick}
      style={{ minHeight: CALENDAR.DAY_CELL_HEIGHT }}
      className={cn(
        'p-2 border-b border-r border-border/50 transition-colors cursor-pointer',
        !isCurrentMonth && 'bg-muted/5 opacity-30',
        isCurrentMonth && 'bg-background hover:bg-card-hover',
        isWeekend && isCurrentMonth && 'bg-muted/5',
        isToday && 'ring-1 ring-inset ring-primary/50',
        isSelected && 'bg-primary/5',
        isOver && isCurrentMonth && 'bg-primary/10 ring-2 ring-inset ring-primary',
        isLastColumn && 'border-r-0',
        isLastRow && 'border-b-0'
      )}
    >
      {/* Date Number */}
      <div className="flex items-center justify-between mb-1.5">
        <span
          className={cn(
            'inline-flex items-center justify-center text-xs',
            isToday
              ? 'w-6 h-6 rounded-full bg-primary text-primary-foreground font-medium'
              : isCurrentMonth
                ? 'text-foreground'
                : 'text-muted-foreground'
          )}
        >
          {day}
        </span>
        {tasks.length > CALENDAR.MAX_VISIBLE_TASKS && (
          <span className="text-[10px] text-muted-foreground">
            +{tasks.length - CALENDAR.MAX_VISIBLE_TASKS}
          </span>
        )}
      </div>

      {/* Tasks */}
      <div className="space-y-0.5">
        {tasks.slice(0, CALENDAR.MAX_VISIBLE_TASKS).map((task) => (
          <DraggableTaskPill
            key={task.id}
            task={task}
            phaseColor={getPhaseColor(task.phase_id)}
            onClick={() => onTaskClick(task.id)}
          />
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// SELECTED DATE PANEL
// Expanded view when clicking on a date
// =============================================================================

interface DatePanelProps {
  date: Date
  tasks: Task[]
  phases: Phase[]
  onTaskClick: (taskId: string) => void
  onClose: () => void
}

function SelectedDatePanel({ date, tasks, phases, onTaskClick, onClose }: DatePanelProps) {
  const getPhaseColor = (phaseId?: string) => {
    if (!phaseId) return 'var(--phase-default)'
    return phases.find((p) => p.id === phaseId)?.color || 'var(--phase-default)'
  }

  return (
    <div className="mt-5 border border-border rounded-lg bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card">
        <h3 className="text-sm font-medium text-foreground">
          {date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </h3>
        <Button variant="ghost" size="sm" onClick={onClose} className="text-xs text-muted-foreground h-7">
          Close
        </Button>
      </div>

      {/* Tasks */}
      <div className="divide-y divide-border/30">
        {tasks.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">No tasks scheduled</p>
          </div>
        ) : (
          tasks.map((task) => {
            const status = getStatusConfig(task.status)
            const priority = getPriorityConfig(task.priority)

            return (
              <div
                key={task.id}
                onClick={() => onTaskClick(task.id)}
                className="flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-card-hover transition-colors"
              >
                {/* Phase Color */}
                <div
                  className="color-dot"
                  style={{ backgroundColor: getPhaseColor(task.phase_id) }}
                />

                {/* Title + Status */}
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    'task-title truncate',
                    task.is_done && 'task-title-done'
                  )}>
                    {task.title}
                  </p>
                  <p className={cn('text-xs mt-0.5', status.textClass)}>{status.label}</p>
                </div>

                {/* Properties */}
                <div className="flex items-center gap-3 flex-shrink-0">
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <FlagIcon size={12} className={cn('opacity-60', priority.className)} />
                    <span className={cn('text-xs', priority.className)}>{priority.label}</span>
                  </div>
                  {task.budget && (
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <DollarIcon size={12} className="opacity-60" />
                      <span className="text-xs font-mono">{formatBudget(task.budget)}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

// =============================================================================
// CALENDAR VIEW (Main Export)
// =============================================================================

export function CalendarView({ phases, tasks, onTaskClick }: LayoutProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)

  // Sync with parent when tasks change
  useEffect(() => {
    setLocalTasks(tasks)
  }, [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()

  // ─────────────────────────────────────────────────────────────────────────────
  // Calendar Grid Computation
  // ─────────────────────────────────────────────────────────────────────────────

  const calendarData = useMemo(() => {
    const firstDayOfMonth = new Date(year, month, 1)
    const lastDayOfMonth = new Date(year, month + 1, 0)
    const startingDayOfWeek = firstDayOfMonth.getDay()
    const daysInMonth = lastDayOfMonth.getDate()
    const daysInPrevMonth = new Date(year, month, 0).getDate()

    const days: Array<{
      date: Date
      day: number
      isCurrentMonth: boolean
      isToday: boolean
      isWeekend: boolean
    }> = []

    const today = new Date()

    // Previous month days
    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i
      const date = new Date(year, month - 1, day)
      days.push({
        date,
        day,
        isCurrentMonth: false,
        isToday: false,
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
      })
    }

    // Current month days
    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(year, month, i)
      const dayOfWeek = date.getDay()
      days.push({
        date,
        day: i,
        isCurrentMonth: true,
        isToday: today.getDate() === i && today.getMonth() === month && today.getFullYear() === year,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      })
    }

    // Next month days (fill to 35 or 42)
    const remaining = days.length <= 35 ? 35 - days.length : 42 - days.length
    for (let i = 1; i <= remaining; i++) {
      const date = new Date(year, month + 1, i)
      days.push({
        date,
        day: i,
        isCurrentMonth: false,
        isToday: false,
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
      })
    }

    return days
  }, [year, month])

  // Group tasks by date
  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>()
    localTasks.forEach((task) => {
      if (task.due_date) {
        const key = formatDateKey(new Date(task.due_date))
        if (!map.has(key)) map.set(key, [])
        map.get(key)?.push(task)
      }
    })
    return map
  }, [localTasks])

  const getTasksForDate = (date: Date) => tasksByDate.get(formatDateKey(date)) || []

  const getPhaseColor = (phaseId?: string) => {
    if (!phaseId) return 'var(--phase-default)'
    return phases.find((p) => p.id === phaseId)?.color || 'var(--phase-default)'
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Navigation
  // ─────────────────────────────────────────────────────────────────────────────

  const goToPrevMonth = () => setCurrentDate(new Date(year, month - 1, 1))
  const goToNextMonth = () => setCurrentDate(new Date(year, month + 1, 1))
  const goToToday = () => {
    setCurrentDate(new Date())
    setSelectedDate(new Date())
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Drag & Drop
  // ─────────────────────────────────────────────────────────────────────────────

  const isDateKey = (id: string): boolean => {
    const parts = id.split('-')
    if (parts.length !== 3) return false
    const [y, m, d] = parts.map(Number)
    return !isNaN(y) && !isNaN(m) && !isNaN(d) && y > 2000
  }

  const getTaskDateKey = (taskId: string): string | null => {
    const task = localTasks.find((c) => c.id === taskId)
    if (!task?.due_date) return null
    return formatDateKey(new Date(task.due_date))
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) return

    const taskId = active.id as string
    const overId = over.id as string

    // Determine target date
    let targetDateKey: string | null = null

    if (isDateKey(overId)) {
      targetDateKey = overId
    } else {
      targetDateKey = getTaskDateKey(overId)
    }

    if (!targetDateKey) return

    // Check if same date
    const sourceTask = localTasks.find((c) => c.id === taskId)
    if (sourceTask?.due_date) {
      const sourceKey = formatDateKey(new Date(sourceTask.due_date))
      if (sourceKey === targetDateKey) return
    }

    // Parse target date and update task
    const [yearStr, monthStr, dayStr] = targetDateKey.split('-')
    const targetDate = new Date(parseInt(yearStr), parseInt(monthStr), parseInt(dayStr))

    setLocalTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, due_date: toISODateString(targetDate) } : task
      )
    )
  }

  const activeTask = activeId ? localTasks.find((c) => c.id === activeId) : null

  // ─────────────────────────────────────────────────────────────────────────────
  // Stats
  // ─────────────────────────────────────────────────────────────────────────────

  const monthStats = useMemo(() => {
    const tasksThisMonth = localTasks.filter((task) => {
      if (!task.due_date) return false
      const d = new Date(task.due_date)
      return d.getMonth() === month && d.getFullYear() === year
    })
    return {
      total: tasksThisMonth.length,
      done: tasksThisMonth.filter((c) => c.is_done).length,
    }
  }, [localTasks, month, year])

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="h-full flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-medium text-foreground">
              {MONTHS[month]} {year}
            </h2>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{monthStats.total} tasks</span>
              {monthStats.done > 0 && (
                <>
                  <span>·</span>
                  <span className="text-status-done">{monthStats.done} done</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" onClick={goToPrevMonth}>
              <ChevronLeftIcon size={16} />
            </Button>
            <Button variant="ghost" size="sm" onClick={goToToday} className="text-xs h-7 px-2">
              Today
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={goToNextMonth}>
              <ChevronRightIcon size={16} />
            </Button>
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-5">
            {/* Calendar Grid */}
            <div className="border border-border rounded-lg overflow-hidden">
              {/* Day Headers */}
              <div className="grid grid-cols-7 bg-card border-b border-border">
                {DAYS_SHORT.map((day, i) => (
                  <div
                    key={day}
                    className={cn(
                      'px-3 py-2.5 text-xs font-medium text-center',
                      i === 0 || i === 6 ? 'text-muted-foreground/50' : 'text-muted-foreground'
                    )}
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar Days */}
              <div className="grid grid-cols-7">
                {calendarData.map((item, idx) => {
                  const tasks = item.isCurrentMonth ? getTasksForDate(item.date) : []
                  const isSelected =
                    selectedDate &&
                    selectedDate.getDate() === item.day &&
                    selectedDate.getMonth() === item.date.getMonth() &&
                    selectedDate.getFullYear() === item.date.getFullYear()

                  return (
                    <DroppableDayCell
                      key={idx}
                      date={item.date}
                      day={item.day}
                      isCurrentMonth={item.isCurrentMonth}
                      isToday={item.isToday}
                      isWeekend={item.isWeekend}
                      isSelected={!!isSelected}
                      isLastColumn={idx % 7 === 6}
                      isLastRow={Math.floor(idx / 7) === Math.floor((calendarData.length - 1) / 7)}
                      tasks={tasks}
                      getPhaseColor={getPhaseColor}
                      onDateClick={() => item.isCurrentMonth && setSelectedDate(item.date)}
                      onTaskClick={onTaskClick}
                    />
                  )
                })}
              </div>
            </div>

            {/* Selected Date Panel */}
            {selectedDate && (
              <SelectedDatePanel
                date={selectedDate}
                tasks={getTasksForDate(selectedDate)}
                phases={phases}
                onTaskClick={onTaskClick}
                onClose={() => setSelectedDate(null)}
              />
            )}

            {/* Legend */}
            <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
              {phases.slice(0, 5).map((phase) => (
                <div key={phase.id} className="flex items-center gap-1.5">
                  <div className="color-dot" style={{ backgroundColor: phase.color }} />
                  <span>{phase.name}</span>
                </div>
              ))}
            </div>
          </div>
        </ScrollArea>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <TaskPillOverlay task={activeTask} phaseColor={getPhaseColor(activeTask.phase_id)} />
        )}
      </DragOverlay>
    </DndContext>
  )
}
