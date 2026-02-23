// =============================================================================
// TASKS PAGE
// List all tasks across all plots with tab-based status filtering
// =============================================================================

import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CheckSquare, Loader2 } from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
import { toast } from 'sonner'
import type { TaskListItem } from '@/types'

// =============================================================================
// STATUS TABS
// =============================================================================

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'todo', label: 'To Do' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'done', label: 'Done' },
  { key: 'blocked', label: 'Blocked' },
] as const

type TabKey = (typeof TABS)[number]['key']

// =============================================================================
// TASK ROW
// =============================================================================

function TaskRow({
  task,
  onToggleDone,
}: {
  task: TaskListItem
  onToggleDone: (task: TaskListItem) => void
}) {
  const statusCfg = getStatusConfig(task.status)
  const priorityCfg = getPriorityConfig(task.priority)

  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border last:border-b-0 hover:bg-muted/30 transition-colors group">
      {/* Done checkbox */}
      <button
        onClick={(e) => {
          e.preventDefault()
          onToggleDone(task)
        }}
        className="flex-shrink-0"
      >
        <div
          className={cn(
            'w-4 h-4 rounded-sm border flex items-center justify-center transition-colors',
            task.is_done
              ? 'bg-primary border-primary'
              : 'border-muted-foreground/30 hover:border-primary/50'
          )}
        >
          {task.is_done && (
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-white">
              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>
      </button>

      {/* Title */}
      <Link
        to={`/tasks/${task.id}`}
        className={cn(
          'flex-1 text-sm truncate hover:text-primary transition-colors',
          task.is_done ? 'line-through text-muted-foreground' : 'text-foreground'
        )}
      >
        {task.title}
      </Link>

      {/* Status dot */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <div className={cn('w-2 h-2 rounded-full', statusCfg.dotClass)} />
        <span className={cn('text-xs', statusCfg.textClass)}>{statusCfg.label}</span>
      </div>

      {/* Priority */}
      <span className={cn('text-xs flex-shrink-0 w-16 text-right', priorityCfg.className)}>
        {priorityCfg.label}
      </span>

      {/* Plot name */}
      <Link
        to={`/plots/${task.plot_id}`}
        className="text-xs text-muted-foreground hover:text-foreground transition-colors truncate max-w-[140px] flex-shrink-0"
      >
        {task.plot_name}
      </Link>

      {/* Due date */}
      {task.due_date && (
        <span className="text-xs text-muted-foreground flex-shrink-0 w-20 text-right">
          {new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </span>
      )}
    </div>
  )
}

// =============================================================================
// PAGE
// =============================================================================

export function TasksPage() {
  const [tasks, setTasks] = useState<TaskListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabKey>('all')

  useEffect(() => {
    api.getAllTasks({ limit: 200 })
      .then(setTasks)
      .catch((e) => setError(e.message || 'Failed to load tasks'))
      .finally(() => setLoading(false))
  }, [])

  const handleToggleDone = useCallback(async (task: TaskListItem) => {
    const newDone = !task.is_done
    const newStatus = newDone ? 'done' : 'todo'

    // Optimistic update
    setTasks(prev =>
      prev.map(t =>
        t.id === task.id ? { ...t, is_done: newDone, status: newStatus } : t
      )
    )

    try {
      await api.updateTask(task.id, { is_done: newDone })
    } catch {
      // Revert on failure
      setTasks(prev =>
        prev.map(t =>
          t.id === task.id ? { ...t, is_done: task.is_done, status: task.status } : t
        )
      )
      toast.error('Failed to update task')
    }
  }, [])

  // Filter tasks by active tab
  const filtered = activeTab === 'all' ? tasks : tasks.filter(t => t.status === activeTab)

  // Counts for each tab
  const counts: Record<TabKey, number> = {
    all: tasks.length,
    todo: tasks.filter(t => t.status === 'todo').length,
    in_progress: tasks.filter(t => t.status === 'in_progress').length,
    done: tasks.filter(t => t.status === 'done').length,
    blocked: tasks.filter(t => t.status === 'blocked').length,
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <CheckSquare className="w-5 h-5 text-muted-foreground" />
          <h1 className="text-xl font-semibold">Tasks</h1>
          <span className="text-sm text-muted-foreground">
            {tasks.length} task{tasks.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Tabs */}
        <div className="flex gap-0 border-b border-border mb-4">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                activeTab === tab.key
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
              {counts[tab.key] > 0 && (
                <span className="ml-1.5 text-xs text-muted-foreground">{counts[tab.key]}</span>
              )}
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center h-48 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-48 text-sm text-destructive">
            {error}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
            <CheckSquare className="w-8 h-8" />
            <p className="text-sm">
              {activeTab === 'all'
                ? 'No tasks yet'
                : `No ${TABS.find(t => t.key === activeTab)?.label.toLowerCase()} tasks`}
            </p>
            {activeTab === 'all' && (
              <p className="text-xs">Tasks from your plots will appear here.</p>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-border overflow-hidden">
            {filtered.map(task => (
              <TaskRow key={task.id} task={task} onToggleDone={handleToggleDone} />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
