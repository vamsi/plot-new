// =============================================================================
// SHARED PLOT PAGE
// Public read-only view with Outline mode (default) and Views mode
// =============================================================================

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { Logo, SparkIcon } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Download, Table, FileCode, Calendar } from 'lucide-react'
import { exportPlotAsCSV, exportPlotAsMarkdown } from '@/lib/export'
import {
  ReadOnlyListView,
  ReadOnlyCalendarView,
  ReadOnlyTimelineView,
  ReadOnlyGridView,
} from './read-only-views'
import {
  OutlineReadOnly,
  OutlineModeToggle,
} from '@/components/outline'
import { ArtifactRenderer } from '@/components/task-detail'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import type { SharedPlotWithTasks, SharedTask, SharedArtifact, SharedView } from '@/types'

// =============================================================================
// TASK FILTERING & SORTING FOR SHARED VIEWS
// =============================================================================

interface Phase {
  id: string
  name: string
  color: string
}

function filterSharedTasks(tasks: SharedTask[], view: SharedView): SharedTask[] {
  const config = view.config
  if (!config) return tasks

  return tasks.filter(task => {
    if (config.filters?.status?.length && !config.filters.status.includes(task.status)) {
      return false
    }
    if (config.filters?.priority?.length && !config.filters.priority.includes(task.priority)) {
      return false
    }
    if (config.filters?.phase?.length && task.phase_id && !config.filters.phase.includes(task.phase_id)) {
      return false
    }
    if (config.settings?.showCompleted === false && task.status === 'done') {
      return false
    }
    return true
  })
}

function sortSharedTasks(tasks: SharedTask[], view: SharedView, phases: Phase[]): SharedTask[] {
  const sort = view.config?.sort
  if (!sort) return tasks

  const sorted = [...tasks]
  sorted.sort((a, b) => {
    let comparison = 0
    switch (sort.field) {
      case 'title':
        comparison = a.title.localeCompare(b.title)
        break
      case 'status': {
        const order: Record<string, number> = { todo: 0, in_progress: 1, blocked: 2, done: 3 }
        comparison = (order[a.status] ?? 99) - (order[b.status] ?? 99)
        break
      }
      case 'priority': {
        const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
        comparison = (order[a.priority] ?? 99) - (order[b.priority] ?? 99)
        break
      }
      case 'due_date': {
        const aD = a.due_date ? new Date(a.due_date).getTime() : Infinity
        const bD = b.due_date ? new Date(b.due_date).getTime() : Infinity
        comparison = aD - bD
        break
      }
      case 'phase': {
        const aIdx = phases.findIndex(p => p.id === a.phase_id)
        const bIdx = phases.findIndex(p => p.id === b.phase_id)
        comparison = aIdx - bIdx
        break
      }
      default:
        comparison = a.order - b.order
    }
    return sort.direction === 'desc' ? -comparison : comparison
  })
  return sorted
}

// =============================================================================
// STATUS / PRIORITY HELPERS
// =============================================================================

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'in_progress': return 'bg-status-in-progress/15 text-status-in-progress'
    case 'done': return 'bg-status-done/15 text-status-done'
    case 'blocked': return 'bg-status-blocked/15 text-status-blocked'
    default: return 'bg-muted text-muted-foreground'
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'todo': return 'Backlog'
    case 'in_progress': return 'In Progress'
    case 'done': return 'Done'
    case 'blocked': return 'Blocked'
    default: return status.replace('_', ' ')
  }
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// =============================================================================
// SHARED TASK DETAIL PANEL
// =============================================================================

interface TaskDetailPanelProps {
  task: SharedTask
  artifacts: SharedArtifact[]
  phaseName?: string
  phaseColor?: string
  onClose: () => void
}

function TaskDetailPanel({ task, artifacts, phaseName, phaseColor, onClose }: TaskDetailPanelProps) {
  const taskArtifacts = artifacts.filter(a => a.task_id === task.id)

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-background/80 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-2xl bg-background border-l border-border shadow-xl animate-slide-in-right overflow-hidden flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="text-2xl font-semibold text-foreground">{task.title}</h2>
            <button
              onClick={onClose}
              className="p-1 rounded-md hover:bg-muted transition-colors text-muted-foreground flex-shrink-0"
              aria-label="Close"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          {/* Property box */}
          <div className="border border-border rounded-xl py-1">
            {/* Status row */}
            <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg">
              <span className="text-[13px] text-muted-foreground w-24">Status</span>
              <span className={cn('status-badge', getStatusBadgeClass(task.status))}>
                {getStatusLabel(task.status)}
              </span>
            </div>
            {/* Priority row */}
            <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg">
              <span className="text-[13px] text-muted-foreground w-24">Priority</span>
              <div className="flex items-center gap-1.5">
                <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                <span className="text-[13px] text-foreground capitalize">{task.priority}</span>
              </div>
            </div>
            {/* Phase row */}
            {phaseName && (
              <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg">
                <span className="text-[13px] text-muted-foreground w-24">Phase</span>
                <div className="flex items-center gap-1.5">
                  <div className="color-dot" style={{ backgroundColor: phaseColor || '#6B7280' }} />
                  <span className="text-[13px] text-foreground">{phaseName}</span>
                </div>
              </div>
            )}
            {/* Due date row */}
            {task.due_date && (
              <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg">
                <span className="text-[13px] text-muted-foreground w-24">Due Date</span>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-[13px] text-foreground">{new Date(task.due_date).toLocaleDateString()}</span>
                </div>
              </div>
            )}
          </div>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-6 space-y-6">
            {task.description && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Description</h3>
                <div className="text-sm leading-relaxed">
                  <MarkdownMessage content={task.description} />
                </div>
              </div>
            )}
            {taskArtifacts.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-3">Artifacts</h3>
                <div className="space-y-4">
                  {taskArtifacts.map(artifact => (
                    <div
                      key={artifact.id}
                      className="border border-border rounded-lg overflow-hidden bg-card"
                    >
                      {/* Artifact header */}
                      <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-muted/30">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-sm font-medium flex-shrink-0"
                          style={{ backgroundColor: artifact.type_color || '#6366F1' }}
                        >
                          {artifact.icon || artifact.artifact_type.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-medium text-foreground truncate">{artifact.title}</h4>
                        </div>
                        <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded uppercase tracking-wider flex-shrink-0">
                          {artifact.type_label || artifact.artifact_type}
                        </span>
                      </div>
                      {/* Artifact content */}
                      <div className="p-4">
                        <ArtifactRenderer
                          type={artifact.artifact_type_key ?? String(artifact.artifact_type)}
                          content={artifact.content as Record<string, unknown> | null | undefined}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

// =============================================================================
// READ-ONLY BOARD VIEW
// =============================================================================

interface ReadOnlyBoardViewProps {
  phases: Phase[]
  tasks: SharedTask[]
  onTaskClick: (task: SharedTask) => void
}

function ReadOnlyBoardView({ phases, tasks, onTaskClick }: ReadOnlyBoardViewProps) {
  const tasksByPhase = useMemo(() => {
    const grouped: Record<string, SharedTask[]> = {}
    phases.forEach(phase => {
      grouped[phase.id] = tasks.filter(c => c.phase_id === phase.id)
    })
    const uncategorized = tasks.filter(c => !c.phase_id || !phases.find(p => p.id === c.phase_id))
    if (uncategorized.length > 0) {
      grouped['_uncategorized'] = uncategorized
    }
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
      <div className="flex gap-4 p-4 pb-8 min-w-max">
        {allPhases.map(phase => (
          <div
            key={phase.id}
            className="flex-shrink-0 rounded-lg border border-border/50 bg-card p-3"
            style={{ width: 300 }}
          >
            <div className="flex items-center gap-2 mb-3">
              <div className="color-dot-lg" style={{ backgroundColor: phase.color }} />
              <h3 className="text-sm font-medium text-foreground">{phase.name}</h3>
              <span className="text-xs text-muted-foreground">
                {tasksByPhase[phase.id]?.length || 0}
              </span>
            </div>
            <div className="space-y-2">
              {(tasksByPhase[phase.id] || []).map(task => {
                const isDone = task.status === 'done'
                return (
                  <div
                    key={task.id}
                    onClick={() => onTaskClick(task)}
                    className={cn(
                      'task-card cursor-pointer',
                      isDone && 'task-done',
                    )}
                  >
                    <h4 className={cn(
                      'task-title leading-snug mb-2',
                      isDone && 'task-title-done',
                    )}>
                      {task.title}
                    </h4>
                    <div className="flex items-center gap-2">
                      <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                      <span className={cn('status-badge', getStatusBadgeClass(task.status))}>
                        {getStatusLabel(task.status)}
                      </span>
                      {task.due_date && (
                        <span className="text-xs text-muted-foreground ml-auto">
                          {formatShortDate(task.due_date)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}

// =============================================================================
// MAIN PAGE
// =============================================================================

export function SharedPlotPage() {
  const { shareToken } = useParams<{ shareToken: string }>()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()
  const [data, setData] = useState<SharedPlotWithTasks | null>(null)
  const [artifacts, setArtifacts] = useState<SharedArtifact[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedTask, setSelectedTask] = useState<SharedTask | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [isForking, setIsForking] = useState(false)

  // Mode: outline (default) or views
  const [mode, setMode] = useState<'outline' | 'views'>('outline')
  const [activeViewId, setActiveViewId] = useState<string | null>(null)

  // Fetch shared plot
  useEffect(() => {
    if (!shareToken) return

    const fetchData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const plotData = await api.getSharedPlot(shareToken)
        setData(plotData)

        // Set first view as default when switching to views mode
        if (plotData.views?.length > 0) {
          setActiveViewId(plotData.views[0].id)
        }

        // Fetch artifacts
        const artifactsData = await api.getSharedArtifacts(shareToken)
        setArtifacts(artifactsData)
      } catch (err) {
        console.error('Failed to fetch shared plot:', err)
        setError('This shared plot does not exist or has been removed.')
      } finally {
        setIsLoading(false)
      }
    }

    fetchData()
  }, [shareToken])

  // Fade-in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Convert plot phases to display format
  const phases: Phase[] = useMemo(() => {
    if (!data?.plot.phases) return []
    return data.plot.phases.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color || '#3B82F6',
    }))
  }, [data?.plot.phases])

  // Phase maps for detail panel
  const phaseMap = useMemo(() => {
    const m: Record<string, string> = {}
    phases.forEach(p => { m[p.id] = p.name })
    return m
  }, [phases])

  const phaseColorMap = useMemo(() => {
    const m: Record<string, string> = {}
    phases.forEach(p => { m[p.id] = p.color })
    return m
  }, [phases])

  // Shared views from API
  const sharedViews = useMemo(() => {
    return (data?.views || []) as SharedView[]
  }, [data?.views])

  // Active view
  const activeView = useMemo(() => {
    return sharedViews.find(v => v.id === activeViewId) || sharedViews[0] || null
  }, [sharedViews, activeViewId])

  // All tasks sorted by order as base
  const allTasks = useMemo(() => {
    if (!data?.tasks) return []
    return [...data.tasks].sort((a, b) => a.order - b.order)
  }, [data?.tasks])

  // Apply active view's filters & sort
  const viewTasks = useMemo(() => {
    if (!activeView) return allTasks
    const filtered = filterSharedTasks(allTasks, activeView)
    return sortSharedTasks(filtered, activeView, phases)
  }, [allTasks, activeView, phases])

  const handleTaskClick = useCallback((task: SharedTask) => {
    setSelectedTask(task)
  }, [])

  // Fork: duplicate the shared plot into the user's account
  const handleFork = useCallback(async () => {
    if (!shareToken) return
    if (!isAuthenticated) {
      // Redirect to signup with return URL + fork action
      navigate(`/signup?redirect=${encodeURIComponent(`/share/${shareToken}`)}&action=fork`)
      return
    }
    try {
      setIsForking(true)
      const result = await api.forkSharedPlot(shareToken)
      navigate(`/plots/${result.plot_id}`)
    } catch (err) {
      console.error('Failed to fork plot:', err)
      setIsForking(false)
    }
  }, [shareToken, isAuthenticated, navigate])

  // Export helpers using shared plot data
  const handleExportCSV = useCallback(() => {
    if (!data) return
    const plotLike = { name: data.plot.name, description: data.plot.description }
    const tasksLike = allTasks.map(c => ({
      title: c.title,
      phase_id: c.phase_id,
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      description: c.description,
    }))
    exportPlotAsCSV(plotLike as any, tasksLike as any, phases as any)
  }, [data, allTasks, phases])

  const handleExportMarkdown = useCallback(() => {
    if (!data) return
    const plotLike = { name: data.plot.name, description: data.plot.description }
    const tasksLike = allTasks.map(c => ({
      title: c.title,
      phase_id: c.phase_id,
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      description: c.description,
    }))
    exportPlotAsMarkdown(plotLike as any, tasksLike as any, phases as any)
  }, [data, allTasks, phases])

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading shared plot...</p>
        </div>
      </div>
    )
  }

  // Error state
  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center max-w-md px-4">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted-foreground">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-foreground mb-2">Plot Not Found</h1>
          <p className="text-muted-foreground mb-6">{error}</p>
          <Link
            to="/"
            className="text-primary hover:underline"
          >
            Go to homepage
          </Link>
        </div>
      </div>
    )
  }

  const { plot } = data

  // Render the active view (for views mode)
  const renderView = () => {
    const layout = activeView?.layout || 'board'
    const viewProps = { phases, tasks: viewTasks, onTaskClick: handleTaskClick }
    switch (layout) {
      case 'list':
        return <ReadOnlyListView {...viewProps} />
      case 'calendar':
        return <ReadOnlyCalendarView {...viewProps} />
      case 'timeline':
        return <ReadOnlyTimelineView {...viewProps} />
      case 'grid':
        return <ReadOnlyGridView {...viewProps} />
      case 'board':
      default:
        return <ReadOnlyBoardView {...viewProps} />
    }
  }

  return (
    <div
      className={cn(
        'min-h-screen flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0',
      )}
    >
      {/* Header */}
      <header className="h-14 border-b border-border flex items-center px-5 gap-4 flex-shrink-0">
        <Link
          to="/"
          className="flex items-center gap-2.5 hover:opacity-80 transition-opacity"
        >
          <Logo size={22} />
          <span className="text-sm font-semibold text-foreground">Plot</span>
        </Link>

        <div className="w-px h-6 bg-border" />

        <div className="flex items-center gap-3 flex-1 min-w-0">
          <h1 className="text-sm font-medium text-foreground truncate">{plot.name}</h1>
        </div>

        {/* Export dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
              <Download size={15} />
              <span className="hidden sm:inline">Export</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={handleExportCSV}>
              <Table size={14} className="mr-2" />
              Export as CSV
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleExportMarkdown}>
              <FileCode size={14} className="mr-2" />
              Export as Markdown
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Fork / Use this plot button */}
        <Button
          size="sm"
          onClick={handleFork}
          disabled={isForking}
          className="gap-1.5"
        >
          <SparkIcon size={14} />
          <span className="hidden sm:inline">{isForking ? 'Copying...' : 'Use this plot'}</span>
          <span className="sm:hidden">{isForking ? '...' : 'Use'}</span>
        </Button>

        <ThemeToggle />
      </header>

      {/* Mode toggle bar */}
      <OutlineModeToggle
        mode={mode}
        views={sharedViews}
        activeViewId={activeViewId}
        onOutline={() => setMode('outline')}
        onViewSelect={(viewId) => {
          setMode('views')
          setActiveViewId(viewId)
        }}
      />

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        {mode === 'outline' ? (
          <OutlineReadOnly
            data={data}
            artifacts={artifacts}
            overviewHtml={plot.overview_html}
            onTaskClick={handleTaskClick}
            onSwitchToViews={() => {
              setMode('views')
              if (sharedViews.length > 0) {
                setActiveViewId(sharedViews[0].id)
              }
            }}
            onUseTemplate={handleFork}
            isForking={isForking}
          />
        ) : (
          renderView()
        )}
      </div>

      {/* Task Detail Panel */}
      {selectedTask && (
        <TaskDetailPanel
          task={selectedTask}
          artifacts={artifacts}
          phaseName={selectedTask.phase_id ? phaseMap[selectedTask.phase_id] : undefined}
          phaseColor={selectedTask.phase_id ? phaseColorMap[selectedTask.phase_id] : undefined}
          onClose={() => setSelectedTask(null)}
        />
      )}

      {/* Simple footer for views mode */}
      {mode === 'views' && (
        <footer className="border-t border-border px-5 py-3 text-center">
          <p className="text-xs text-muted-foreground">
            Shared via{' '}
            <Link to="/" className="text-primary hover:underline">
              Plot
            </Link>
          </p>
        </footer>
      )}
    </div>
  )
}
