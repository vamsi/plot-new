// =============================================================================
// CALENDAR VIEW
// Month calendar with draggable task pills and date-based organization.
// =============================================================================

import { useState, useMemo, useEffect, useCallback } from 'react'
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
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { Paperclip } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useMobile } from '@/hooks/use-mobile'
import { CALENDAR, DAYS_SHORT, MONTHS } from '@/constants'
import type { Task } from '@/types'

const DAYS_NARROW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

import {
  type LayoutProps,
  ArtifactPreviewModal,
  formatDateKey,
  toISODateString,
  getStatusCSSColor,
} from './shared'

// =============================================================================
// DRAGGABLE TASK PILL
// Compact pill shown in calendar cells
// =============================================================================

interface TaskPillProps {
  task: Task
  statusColor: string
  onClick: () => void
  onArtifactClick?: (taskId: string, taskTitle: string) => void
}

function DraggableTaskPill({ task, statusColor, onClick, onArtifactClick }: TaskPillProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  const isDone = task.status === 'done'
  const artifactCount = task.artifact_count ?? 0

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, height: CALENDAR.TASK_HEIGHT }}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      tabIndex={0}
      className={cn(
        'flex items-center gap-1.5 px-2 rounded-md cursor-grab transition-all focus-ring',
        'border border-border/40 hover:border-border hover:bg-card hover:shadow-sm',
        isDone && 'task-done',
        isDragging && 'opacity-50 cursor-grabbing'
      )}
    >
      <div
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ backgroundColor: statusColor }}
      />
      <span className={cn(
        'task-title truncate',
        isDone && 'task-title-done'
      )}>
        {task.title}
      </span>
      {artifactCount > 0 && (
        <button
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); onArtifactClick?.(task.id, task.title) }}
          className="flex items-center gap-0.5 ml-auto flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
        >
          <Paperclip className="w-2.5 h-2.5" />
          <span className="text-[9px] tabular-nums">{artifactCount}</span>
        </button>
      )}
    </div>
  )
}

// =============================================================================
// TASK PILL OVERLAY
// Drag preview shown while dragging
// =============================================================================

function TaskPillOverlay({ task, statusColor }: { task: Task; statusColor: string }) {
  const isDone = task.status === 'done'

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
        style={{ backgroundColor: statusColor }}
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
  isLastColumn: boolean
  isLastRow: boolean
  tasks: Task[]
  onTaskClick: (taskId: string) => void
  onArtifactClick?: (taskId: string, taskTitle: string) => void
}

function DroppableDayCell({
  date,
  day,
  isCurrentMonth,
  isToday,
  isWeekend,
  isLastColumn,
  isLastRow,
  tasks,
  onTaskClick,
  onArtifactClick,
}: DayCellProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: formatDateKey(date),
    data: { date },
  })

  return (
    <div
      ref={setNodeRef}
      style={{ minHeight: CALENDAR.DAY_CELL_HEIGHT }}
      className={cn(
        'p-2 border-b border-r border-border/50 transition-colors',
        !isCurrentMonth && 'bg-muted/5 opacity-30',
        isCurrentMonth && 'bg-background',
        isWeekend && isCurrentMonth && 'bg-muted/5',
        isToday && 'ring-1 ring-inset ring-primary/50',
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
          <Popover>
            <PopoverTrigger asChild>
              <button
                onClick={e => e.stopPropagation()}
                className="text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted rounded px-1 py-0.5 transition-colors"
              >
                +{tasks.length - CALENDAR.MAX_VISIBLE_TASKS} more
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-64 p-2 space-y-1"
              onClick={e => e.stopPropagation()}
            >
              <p className="text-[11px] font-medium text-muted-foreground px-1 mb-1">
                {date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                <span className="ml-1 text-muted-foreground/60">· {tasks.length} tasks</span>
              </p>
              {tasks.map(task => (
                <button
                  key={task.id}
                  onClick={() => onTaskClick(task.id)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left hover:bg-card-hover transition-colors"
                >
                  <div
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: getStatusCSSColor(task.status) }}
                  />
                  <span className={cn(
                    'text-xs truncate',
                    task.status === 'done' && 'line-through text-muted-foreground'
                  )}>
                    {task.title}
                  </span>
                  {(task.artifact_count ?? 0) > 0 && (
                    <button
                      onClick={e => { e.stopPropagation(); onArtifactClick?.(task.id, task.title) }}
                      className="ml-auto flex items-center gap-0.5 text-muted-foreground hover:text-foreground flex-shrink-0"
                    >
                      <Paperclip className="w-2.5 h-2.5" />
                      <span className="text-[9px]">{task.artifact_count}</span>
                    </button>
                  )}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        )}
      </div>

      {/* Tasks */}
      <div className="space-y-0.5">
        {tasks.slice(0, CALENDAR.MAX_VISIBLE_TASKS).map((task) => (
          <DraggableTaskPill
            key={task.id}
            task={task}
            statusColor={getStatusCSSColor(task.status)}
            onClick={() => onTaskClick(task.id)}
            onArtifactClick={onArtifactClick}
          />
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// CALENDAR VIEW (Main Export)
// =============================================================================

export function CalendarView({ tasks, onTaskClick, onTaskUpdate }: LayoutProps) {
  const isMobile = useMobile()
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [artifactModalTask, setArtifactModalTask] = useState<{ id: string; title: string } | null>(null)

  const handleArtifactClick = (taskId: string, taskTitle: string) => {
    setArtifactModalTask({ id: taskId, title: taskTitle })
  }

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

  const localTaskMap = useMemo(() => new Map(localTasks.map(t => [t.id, t])), [localTasks])

  const getTasksForDate = useCallback((date: Date) => tasksByDate.get(formatDateKey(date)) || [], [tasksByDate])

  // ─────────────────────────────────────────────────────────────────────────────
  // Navigation
  // ─────────────────────────────────────────────────────────────────────────────

  const goToPrevMonth = () => setCurrentDate(new Date(year, month - 1, 1))
  const goToNextMonth = () => setCurrentDate(new Date(year, month + 1, 1))
  const goToToday = () => {
    setCurrentDate(new Date())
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
    const task = localTaskMap.get(taskId)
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
    const sourceTask = localTaskMap.get(taskId)
    if (sourceTask?.due_date) {
      const sourceKey = formatDateKey(new Date(sourceTask.due_date))
      if (sourceKey === targetDateKey) return
    }

    // Parse target date and update task
    const [yearStr, monthStr, dayStr] = targetDateKey.split('-')
    const targetDate = new Date(parseInt(yearStr), parseInt(monthStr), parseInt(dayStr))
    const newDueDate = toISODateString(targetDate)

    setLocalTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, due_date: newDueDate } : task
      )
    )

    // Persist to API
    onTaskUpdate?.(taskId, { due_date: newDueDate })
  }

  const activeTask = activeId ? localTaskMap.get(activeId) ?? null : null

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
      done: tasksThisMonth.filter((c) => c.status === 'done').length,
    }
  }, [localTasks, month, year])

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="h-full flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border/50 flex-shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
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
            <div className={cn(isMobile && 'overflow-x-auto -mx-5 px-5')}>
            <div className={cn(
              'border border-border/50 rounded-xl overflow-hidden shadow-sm',
              isMobile && 'min-w-[600px]'
            )}>
              {/* Day Headers */}
              <div className="grid grid-cols-7 bg-card/80 backdrop-blur-sm border-b border-border">
                {(isMobile ? DAYS_NARROW : DAYS_SHORT).map((day, i) => (
                  <div
                    key={`${day}-${i}`}
                    className={cn(
                      'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-center',
                      i === 0 || i === 6 ? 'text-muted-foreground/40' : 'text-muted-foreground/70'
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

                  return (
                    <DroppableDayCell
                      key={formatDateKey(item.date)}
                      date={item.date}
                      day={item.day}
                      isCurrentMonth={item.isCurrentMonth}
                      isToday={item.isToday}
                      isWeekend={item.isWeekend}
                      isLastColumn={idx % 7 === 6}
                      isLastRow={Math.floor(idx / 7) === Math.floor((calendarData.length - 1) / 7)}
                      tasks={tasks}
                      onTaskClick={onTaskClick}
                      onArtifactClick={handleArtifactClick}
                    />
                  )
                })}
              </div>
            </div>
            </div>

            {/* Status Legend */}
            <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
              {[
                { label: 'To Do', color: 'var(--muted-foreground)' },
                { label: 'Doing', color: 'var(--status-doing)' },
                { label: 'Review', color: 'var(--status-review)' },
                { label: 'Done', color: 'var(--status-done)' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <div className="color-dot" style={{ backgroundColor: item.color }} />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </ScrollArea>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <TaskPillOverlay task={activeTask} statusColor={getStatusCSSColor(activeTask.status)} />
        )}
      </DragOverlay>

      {/* Artifact Preview Modal */}
      <ArtifactPreviewModal
        open={!!artifactModalTask}
        onOpenChange={(open) => { if (!open) setArtifactModalTask(null) }}
        taskId={artifactModalTask?.id ?? ''}
        taskTitle={artifactModalTask?.title ?? ''}
      />
    </DndContext>
  )
}
