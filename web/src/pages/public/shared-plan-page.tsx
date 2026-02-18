// =============================================================================
// SHARED PLAN PAGE
// Public read-only view with Outline mode (default) and Views mode
// =============================================================================

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { Logo, SparkIcon } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Download, Table, FileCode } from 'lucide-react'
import { exportPlanAsCSV, exportPlanAsMarkdown } from '@/lib/export'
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
import type { SharedPlanWithTasks, SharedTask, SharedAttachment, SharedView } from '@/types'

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
      case 'budget':
        comparison = (a.budget || 0) - (b.budget || 0)
        break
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
// SHARED TASK DETAIL PANEL
// =============================================================================

interface TaskDetailPanelProps {
  task: SharedTask
  attachments: SharedAttachment[]
  phaseName?: string
  onClose: () => void
}

function TaskDetailPanel({ task, attachments, phaseName, onClose }: TaskDetailPanelProps) {
  const taskAttachments = attachments.filter(a => a.task_id === task.id)

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-background/80 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-xl bg-background border-l border-border shadow-xl animate-slide-in-right overflow-hidden flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="text-lg font-semibold text-foreground">{task.title}</h2>
            <button
              onClick={onClose}
              className="p-1 rounded-md hover:bg-muted transition-colors text-muted-foreground"
              aria-label="Close"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={task.status === 'done' ? 'success' : 'muted'}>
              {task.status.replace('_', ' ')}
            </Badge>
            <Badge variant={task.priority === 'critical' || task.priority === 'high' ? 'destructive' : 'secondary'}>
              {task.priority}
            </Badge>
            {phaseName && <Badge variant="outline">{phaseName}</Badge>}
          </div>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-6 space-y-6">
            {task.description && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Description</h3>
                <p className="text-sm text-foreground whitespace-pre-wrap">{task.description}</p>
              </div>
            )}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Details</h3>
              <div className="space-y-2 text-sm">
                {task.due_date && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Due:</span>
                    <span>{new Date(task.due_date).toLocaleDateString()}</span>
                  </div>
                )}
                {task.budget && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Budget:</span>
                    <span>${task.budget.toLocaleString()}</span>
                  </div>
                )}
                {task.tags.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-muted-foreground">Tags:</span>
                    {task.tags.map(tag => (
                      <Badge key={tag} variant="secondary">{tag}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {taskAttachments.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-3">Attachments</h3>
                <div className="space-y-3">
                  {taskAttachments.map(attachment => (
                    <div
                      key={attachment.id}
                      className="p-4 border border-border rounded-lg bg-card"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-sm font-medium flex-shrink-0"
                          style={{ backgroundColor: attachment.type_color || '#6366F1' }}
                        >
                          {attachment.icon || attachment.attachment_type.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-medium text-foreground">{attachment.title}</h4>
                          {attachment.description && (
                            <p className="text-xs text-muted-foreground mt-1">{attachment.description}</p>
                          )}
                          <Badge variant="outline" className="mt-2">
                            {attachment.type_label || attachment.attachment_type}
                          </Badge>
                        </div>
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
      <div className="flex gap-4 p-4 min-w-max">
        {allPhases.map(phase => (
          <div key={phase.id} className="w-72 flex-shrink-0">
            <div className="flex items-center gap-2 mb-3 px-1">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: phase.color }}
              />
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
                      'p-3 bg-card border border-border rounded-lg cursor-pointer transition-all',
                      'hover:border-border-hover hover:shadow-xs',
                      isDone && 'opacity-60',
                    )}
                  >
                    <h4 className={cn(
                      'text-sm font-medium text-foreground leading-snug',
                      isDone && 'line-through text-muted-foreground',
                    )}>
                      {task.title}
                    </h4>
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

export function SharedPlanPage() {
  const { shareToken } = useParams<{ shareToken: string }>()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()
  const [data, setData] = useState<SharedPlanWithTasks | null>(null)
  const [attachments, setAttachments] = useState<SharedAttachment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedTask, setSelectedTask] = useState<SharedTask | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [isForking, setIsForking] = useState(false)

  // Mode: outline (default) or views
  const [mode, setMode] = useState<'outline' | 'views'>('outline')
  const [activeViewId, setActiveViewId] = useState<string | null>(null)

  // Fetch shared plan
  useEffect(() => {
    if (!shareToken) return

    const fetchData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const planData = await api.getSharedPlan(shareToken)
        setData(planData)

        // Set first view as default when switching to views mode
        if (planData.views?.length > 0) {
          setActiveViewId(planData.views[0].id)
        }

        // Fetch attachments
        const attachmentsData = await api.getSharedAttachments(shareToken)
        setAttachments(attachmentsData)
      } catch (err) {
        console.error('Failed to fetch shared plan:', err)
        setError('This shared plan does not exist or has been removed.')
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

  // Convert plan phases to display format
  const phases: Phase[] = useMemo(() => {
    if (!data?.plan.phases) return []
    return data.plan.phases.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color || '#3B82F6',
    }))
  }, [data?.plan.phases])

  // Phase map for detail panel
  const phaseMap = useMemo(() => {
    const m: Record<string, string> = {}
    phases.forEach(p => { m[p.id] = p.name })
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

  // Fork: duplicate the shared plan into the user's account
  const handleFork = useCallback(async () => {
    if (!shareToken) return
    if (!isAuthenticated) {
      // Redirect to signup with return URL + fork action
      navigate(`/signup?redirect=${encodeURIComponent(`/share/${shareToken}`)}&action=fork`)
      return
    }
    try {
      setIsForking(true)
      const result = await api.forkSharedPlan(shareToken)
      navigate(`/plans/${result.plan_id}`)
    } catch (err) {
      console.error('Failed to fork plan:', err)
      setIsForking(false)
    }
  }, [shareToken, isAuthenticated, navigate])

  // Export helpers using shared plan data
  const handleExportCSV = useCallback(() => {
    if (!data) return
    const planLike = { name: data.plan.name, description: data.plan.description }
    const tasksLike = allTasks.map(c => ({
      title: c.title,
      phase_id: c.phase_id,
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      budget: c.budget,
      description: c.description,
    }))
    exportPlanAsCSV(planLike as any, tasksLike as any, phases as any)
  }, [data, allTasks, phases])

  const handleExportMarkdown = useCallback(() => {
    if (!data) return
    const planLike = { name: data.plan.name, description: data.plan.description }
    const tasksLike = allTasks.map(c => ({
      title: c.title,
      phase_id: c.phase_id,
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      description: c.description,
    }))
    exportPlanAsMarkdown(planLike as any, tasksLike as any, phases as any)
  }, [data, allTasks, phases])

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading shared plan...</p>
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
          <h1 className="text-xl font-semibold text-foreground mb-2">Plan Not Found</h1>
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

  const { plan } = data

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
          <h1 className="text-sm font-medium text-foreground truncate">{plan.name}</h1>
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

        {/* Fork / Use this plan button */}
        <Button
          size="sm"
          onClick={handleFork}
          disabled={isForking}
          className="gap-1.5"
        >
          <SparkIcon size={14} />
          <span className="hidden sm:inline">{isForking ? 'Copying...' : 'Use this plan'}</span>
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
            attachments={attachments}
            overviewHtml={plan.overview_html}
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
          attachments={attachments}
          phaseName={selectedTask.phase_id ? phaseMap[selectedTask.phase_id] : undefined}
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
