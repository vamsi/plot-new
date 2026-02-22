// =============================================================================
// READ-ONLY VIEWS for shared plot page
// Lightweight view components for public share links
// =============================================================================

import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { TIMELINE_VIEW } from '@/constants'
import type { SharedTask } from '@/types'

// =============================================================================
// SHARED TYPES
// =============================================================================

interface Phase {
  id: string
  name: string
  color: string
}

export interface ReadOnlyViewProps {
  phases: Phase[]
  tasks: SharedTask[]
  onTaskClick: (task: SharedTask) => void
}

// =============================================================================
// LIST VIEW
// =============================================================================

export function ReadOnlyListView({ phases, tasks, onTaskClick }: ReadOnlyViewProps) {
  const tasksByPhase = useMemo(() => {
    const grouped: Record<string, SharedTask[]> = {}
    phases.forEach(p => { grouped[p.id] = tasks.filter(c => c.phase_id === p.id) })
    const uncategorized = tasks.filter(c => !c.phase_id || !phases.find(p => p.id === c.phase_id))
    if (uncategorized.length > 0) grouped['_uncategorized'] = uncategorized
    return grouped
  }, [phases, tasks])

  const allPhases = useMemo(() => {
    const result = [...phases]
    if (tasksByPhase['_uncategorized']?.length) {
      result.push({ id: '_uncategorized', name: 'Uncategorized', color: '#6B7280' })
    }
    return result
  }, [phases, tasksByPhase])

  return (
    <ScrollArea className="h-full">
      <div className="p-4 space-y-6 max-w-3xl">
        {allPhases.map(phase => {
          const phaseTasks = tasksByPhase[phase.id] || []
          if (phaseTasks.length === 0) return null
          return (
            <div key={phase.id}>
              <div className="flex items-center gap-2 mb-2">
                <div className="color-dot-lg" style={{ backgroundColor: phase.color }} />
                <h3 className="text-sm font-medium text-foreground">{phase.name}</h3>
                <span className="text-xs text-muted-foreground">{phaseTasks.length}</span>
              </div>
              <div className="space-y-1">
                {phaseTasks.map(task => (
                  <button
                    key={task.id}
                    onClick={() => onTaskClick(task)}
                    className={cn(
                      'w-full text-left px-3 py-2 rounded-md transition-colors',
                      'hover:bg-muted/60 cursor-pointer',
                      task.status === 'done' && 'opacity-60'
                    )}
                  >
                    <span className={cn(
                      'text-sm text-foreground',
                      task.status === 'done' && 'line-through text-muted-foreground'
                    )}>
                      {task.title}
                    </span>
                  </button>
                ))}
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

export function ReadOnlyCalendarView({ tasks, onTaskClick }: ReadOnlyViewProps) {
  const today = new Date()
  const year = today.getFullYear()
  const month = today.getMonth()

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
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  return (
    <ScrollArea className="h-full">
      <div className="p-4 max-w-4xl">
        <h3 className="text-sm font-medium text-foreground mb-3">{monthName}</h3>
        <div className="grid grid-cols-7 border border-border rounded-lg overflow-hidden">
          {dayNames.map(d => (
            <div key={d} className="px-2 py-1.5 text-xs font-medium text-muted-foreground bg-muted/50 text-center border-b border-border">
              {d}
            </div>
          ))}
          {weeks.flat().map((day, i) => (
            <div
              key={i}
              className={cn(
                'min-h-[80px] p-1 border-b border-r border-border last:border-r-0',
                !day && 'bg-muted/20'
              )}
            >
              {day && (
                <>
                  <span className={cn(
                    'text-xs text-muted-foreground',
                    day === today.getDate() && month === today.getMonth() && 'font-bold text-primary'
                  )}>
                    {day}
                  </span>
                  <div className="space-y-0.5 mt-0.5">
                    {(tasksByDay[day] || []).slice(0, 3).map(task => (
                      <button
                        key={task.id}
                        onClick={() => onTaskClick(task)}
                        className="w-full text-left px-1 py-0.5 rounded text-[10px] leading-tight truncate bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        {task.title}
                      </button>
                    ))}
                    {(tasksByDay[day] || []).length > 3 && (
                      <span className="text-[10px] text-muted-foreground px-1">
                        +{(tasksByDay[day] || []).length - 3} more
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </ScrollArea>
  )
}

// =============================================================================
// TIMELINE VIEW
// =============================================================================

export function ReadOnlyTimelineView({ phases, tasks, onTaskClick }: ReadOnlyViewProps) {
  // Compute timeline span from due_date only
  const maxDay = useMemo(() => {
    let max = 30
    tasks.forEach(c => {
      if (c.due_date) {
        const d = new Date(c.due_date)
        const today = new Date()
        const dayDiff = Math.ceil((d.getTime() - today.getTime()) / 86_400_000)
        if (dayDiff > max) max = dayDiff
      }
    })
    return max + 5
  }, [tasks])

  const tasksByPhase = useMemo(() => {
    const grouped: Record<string, SharedTask[]> = {}
    phases.forEach(p => { grouped[p.id] = tasks.filter(c => c.phase_id === p.id) })
    return grouped
  }, [phases, tasks])

  return (
    <ScrollArea className="h-full">
      <div className="p-4 min-w-max">
        {/* Day header */}
        <div className="flex mb-2 ml-48">
          {Array.from({ length: maxDay }, (_, i) => (
            <div
              key={i}
              style={{ width: TIMELINE_VIEW.CELL_WIDTH }}
              className="text-center text-[10px] text-muted-foreground flex-shrink-0"
            >
              {(i + 1) % 5 === 0 ? i + 1 : ''}
            </div>
          ))}
        </div>

        {/* Phase rows */}
        {phases.map(phase => {
          const phaseTasks = tasksByPhase[phase.id] || []
          if (phaseTasks.length === 0) return null
          return (
            <div key={phase.id} className="mb-4">
              <div className="flex items-center gap-2 mb-1">
                <div className="color-dot" style={{ backgroundColor: phase.color }} />
                <span className="text-xs font-medium text-foreground w-44 truncate">{phase.name}</span>
              </div>
              {phaseTasks.map(task => {
                // Position based on due_date relative to today
                const today = new Date()
                let start = 0
                let width = 3
                if (task.due_date) {
                  const due = new Date(task.due_date)
                  const dayDiff = Math.ceil((due.getTime() - today.getTime()) / 86_400_000)
                  start = Math.max(0, dayDiff - 3)
                  width = 3
                }
                return (
                  <div key={task.id} className="flex items-center mb-1">
                    <div className="w-48 pr-2">
                      <span className="text-[11px] text-muted-foreground truncate block">{task.title}</span>
                    </div>
                    <div className="relative flex-1 h-5">
                      <button
                        onClick={() => onTaskClick(task)}
                        className="absolute top-0 h-5 rounded text-[10px] text-white font-medium px-1.5 truncate hover:opacity-80 transition-opacity"
                        style={{
                          left: `${start * TIMELINE_VIEW.CELL_WIDTH}px`,
                          width: `${width * TIMELINE_VIEW.CELL_WIDTH}px`,
                          backgroundColor: phase.color,
                        }}
                      >
                        {task.title}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}

// =============================================================================
// GRID VIEW
// =============================================================================

export function ReadOnlyGridView({ phases, tasks, onTaskClick }: ReadOnlyViewProps) {
  const phaseMap = useMemo(() => {
    const m: Record<string, Phase> = {}
    phases.forEach(p => { m[p.id] = p })
    return m
  }, [phases])

  return (
    <ScrollArea className="h-full">
      <div className="p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left py-2 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Task</th>
              <th className="text-left py-2 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Phase</th>
              <th className="text-left py-2 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Status</th>
              <th className="text-left py-2 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Priority</th>
              <th className="text-left py-2 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Due</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map(task => {
              const phase = task.phase_id ? phaseMap[task.phase_id] : null
              return (
                <tr
                  key={task.id}
                  onClick={() => onTaskClick(task)}
                  className="border-b border-border/50 hover:bg-muted/40 cursor-pointer transition-colors"
                >
                  <td className="py-2 px-3">
                    <span className={cn(
                      'text-foreground',
                      task.status === 'done' && 'line-through text-muted-foreground'
                    )}>
                      {task.title}
                    </span>
                  </td>
                  <td className="py-2 px-3">
                    {phase && (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="color-dot" style={{ backgroundColor: phase.color }} />
                        {phase.name}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-xs text-muted-foreground capitalize">
                    {task.status.replace('_', ' ')}
                  </td>
                  <td className="py-2 px-3 text-xs text-muted-foreground capitalize">
                    {task.priority}
                  </td>
                  <td className="py-2 px-3 text-xs text-muted-foreground">
                    {task.due_date ? new Date(task.due_date).toLocaleDateString() : ''}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </ScrollArea>
  )
}
