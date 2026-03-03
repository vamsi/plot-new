// =============================================================================
// SHARED PLOT PAGE
// Public read-only view with Outline mode (default) and Views mode.
// Honors all view settings: groupBy, display properties, compact mode,
// filters (including custom properties), and sort (including prop: fields).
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
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Download, Table, FileCode, Calendar, X, AlignLeft, AlertCircle } from 'lucide-react'
import { exportPlotAsCSV, exportPlotAsMarkdown } from '@/lib/export'
import {
  ReadOnlyListView,
  ReadOnlyCalendarView,
  ReadOnlyTimelineView,
  ReadOnlyGridView,
  ViewInfoBar,
} from './read-only-views'
import { ReadOnlyGraphView } from './read-only-graph-view'
import {
  OutlineReadOnly,
  OutlineModeToggle,
} from '@/components/outline'
import { ArtifactRenderer } from '@/components/task-detail'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { ReadOnlyPropertyValue } from './read-only-property-value'
import { groupTasks, formatShortDate, comparePropertyValues } from '@/components/plot-views/shared/utils'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
import { getArtifactTypeConfig, StatusIcon } from '@/components/outline/outline-shared'
import { TASK } from '@/constants/ui'
import type { SharedPlotWithTasks, SharedTask, SharedArtifact, SharedView, PropertyDefinition } from '@/types'

// =============================================================================
// TASK FILTERING & SORTING FOR SHARED VIEWS
// =============================================================================

function filterSharedTasks(
  tasks: SharedTask[],
  view: SharedView,
  propertyDefinitions?: PropertyDefinition[],
): SharedTask[] {
  const config = view.config
  if (!config) return tasks

  return tasks.filter(task => {
    if (config.filters?.status?.length && !config.filters.status.includes(task.status)) {
      return false
    }
    if (config.filters?.priority?.length && (!task.priority || !config.filters.priority.includes(task.priority))) {
      return false
    }
    if (config.settings?.showCompleted === false && task.status === 'done') {
      return false
    }
    // Custom property filters (single-select and multi-select)
    const customFilters = config.filters?.customProperties
    if (customFilters && propertyDefinitions) {
      for (const [propId, allowedValues] of Object.entries(customFilters)) {
        if (!allowedValues?.length) continue
        const pv = task.properties?.[propId]
        // Single select: check option.id
        const singleMatch = pv?.option?.id && allowedValues.includes(pv.option.id)
        // Multi select: check if any selected option matches
        const multiMatch = pv?.options?.some(o => allowedValues.includes(o.id))
        if (!singleMatch && !multiMatch) {
          return false
        }
      }
    }
    return true
  })
}

function sortSharedTasks(
  tasks: SharedTask[],
  view: SharedView,
  propertyDefinitions?: PropertyDefinition[],
): SharedTask[] {
  const sort = view.config?.sort
  if (!sort) return tasks

  const sorted = [...tasks]
  sorted.sort((a, b) => {
    let comparison = 0

    // Custom property sort: `prop:${id}`
    if (sort.field.startsWith('prop:') && propertyDefinitions) {
      const propId = sort.field.slice(5)
      const propDef = propertyDefinitions.find(pd => pd.id === propId)
      if (propDef) {
        comparison = comparePropertyValues(a.properties?.[propId], b.properties?.[propId], propDef)
      }
    } else {
      switch (sort.field) {
        case 'title':
          comparison = a.title.localeCompare(b.title)
          break
        case 'status': {
          const order: Record<string, number> = { todo: 0, in_progress: 1, review: 2, done: 3 }
          comparison = (order[a.status] ?? 99) - (order[b.status] ?? 99)
          break
        }
        case 'priority': {
          const order: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
          comparison = (a.priority ? (order[a.priority] ?? 99) : 999) - (b.priority ? (order[b.priority] ?? 99) : 999)
          break
        }
        case 'due_date': {
          const aD = a.due_date ? new Date(a.due_date).getTime() : Infinity
          const bD = b.due_date ? new Date(b.due_date).getTime() : Infinity
          comparison = aD - bD
          break
        }
        default:
          comparison = a.order - b.order
      }
    }
    return sort.direction === 'desc' ? -comparison : comparison
  })
  return sorted
}

// =============================================================================
// VIEW SETTINGS HELPERS
// =============================================================================

/** Extract view settings from a SharedView, providing sensible defaults */
function getViewSettings(view: SharedView | null) {
  const settings = view?.config?.settings
  return {
    groupBy: settings?.groupBy || 'status',
    compactMode: settings?.compactMode || false,
    properties: settings?.properties || {
      status: true,
      priority: true,
      due_date: true,
    },
  }
}

/** Get non-system property definitions that are visible in the view */
function getVisibleCustomProperties(
  propertyDefinitions: PropertyDefinition[],
  properties: Record<string, boolean>,
): PropertyDefinition[] {
  return propertyDefinitions.filter(pd => {
    if (pd.is_system) return false
    // If the property is explicitly set in visibility, respect it; otherwise show by default
    return properties[pd.id] !== false
  })
}


// =============================================================================
// SHARED TASK DETAIL PANEL
// =============================================================================

/** Type accent colors matching the app's artifact grid */
const TYPE_ACCENTS: Record<string, { bg: string; border: string }> = {
  spreadsheet: { bg: 'bg-emerald-500/5', border: 'border-emerald-500/10' },
  document: { bg: 'bg-blue-500/5', border: 'border-blue-500/10' },
  checklist: { bg: 'bg-amber-500/5', border: 'border-amber-500/10' },
  email: { bg: 'bg-purple-500/5', border: 'border-purple-500/10' },
  visual: { bg: 'bg-pink-500/5', border: 'border-pink-500/10' },
  code: { bg: 'bg-indigo-500/5', border: 'border-indigo-500/10' },
}

interface TaskDetailPanelProps {
  task: SharedTask
  artifacts: SharedArtifact[]
  propertyDefinitions: PropertyDefinition[]
  onClose: () => void
}

function TaskDetailPanel({ task, artifacts, propertyDefinitions, onClose }: TaskDetailPanelProps) {
  const taskArtifacts = artifacts.filter(a => a.task_id === task.id)
  const statusCfg = getStatusConfig(task.status)
  const priorityCfg = getPriorityConfig(task.priority)
  const customProps = propertyDefinitions.filter(pd => !pd.is_system)

  const [openArtifact, setOpenArtifact] = useState<SharedArtifact | null>(null)

  return (
    <>
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-background/80 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-2xl bg-background border-l border-border shadow-xl animate-slide-in-right overflow-hidden flex flex-col">
        {/* Header with close */}
        <div className="flex items-start justify-between gap-4 p-6 pb-0">
          <h2 className="text-xl font-semibold text-foreground">{task.title}</h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-muted transition-colors text-muted-foreground flex-shrink-0"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-6 space-y-5">
            {/* 1. Artifacts — clickable tiles matching the app's grid */}
            {taskArtifacts.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                {taskArtifacts.map(artifact => {
                  const typeKey = artifact.artifact_type_key ?? String(artifact.artifact_type)
                  const config = getArtifactTypeConfig(artifact)
                  const accent = TYPE_ACCENTS[typeKey]
                  return (
                    <button
                      key={artifact.id}
                      onClick={() => setOpenArtifact(artifact)}
                      className={cn(
                        'text-left w-full rounded-xl border hover:border-primary/30 hover:shadow-sm',
                        'transition-all p-3.5 flex flex-col gap-2 h-[150px]',
                        accent ? cn(accent.bg, accent.border) : 'border-border bg-card',
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn('w-7 h-7 rounded-md flex items-center justify-center text-sm flex-shrink-0', config.bg)}>
                          {config.icon}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                          {artifact.type_label || artifact.artifact_type}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-foreground line-clamp-2">{artifact.title}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* 2. Properties — grid of PropertyBlock cards matching the app */}
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex-1 h-px bg-border/40" />
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground/40">Details</span>
                <div className="flex-1 h-px bg-border/40" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
                {/* Status */}
                <div className="rounded-lg bg-muted/30 px-3 py-2.5">
                  <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Status</div>
                  <div className="flex items-center gap-2 text-[13px] text-foreground">
                    <StatusIcon status={task.status} />
                    <span>{statusCfg.label}</span>
                  </div>
                </div>
                {/* Priority */}
                <div className="rounded-lg bg-muted/30 px-3 py-2.5">
                  <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Priority</div>
                  {task.priority && priorityCfg ? (
                    <div className="flex items-center gap-2 text-[13px]">
                      <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                      <span className="text-foreground capitalize">{priorityCfg.label}</span>
                    </div>
                  ) : (
                    <span className="text-[13px] text-muted-foreground/50">None</span>
                  )}
                </div>
                {/* Due date */}
                <div className="rounded-lg bg-muted/30 px-3 py-2.5">
                  <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Due date</div>
                  {task.due_date ? (
                    <div className="flex items-center gap-2 text-[13px] text-foreground">
                      <Calendar className="w-3.5 h-3.5 text-muted-foreground/50" />
                      <span>{formatShortDate(task.due_date)}</span>
                    </div>
                  ) : (
                    <span className="text-[13px] text-muted-foreground/50">None</span>
                  )}
                </div>
                {/* Custom properties */}
                {customProps.map(pd => {
                  const pv = task.properties?.[pd.id]
                  return (
                    <div key={pd.id} className="rounded-lg bg-muted/30 px-3 py-2.5">
                      <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">{pd.name}</div>
                      <ReadOnlyPropertyValue value={pv} definition={pd} size="md" />
                    </div>
                  )
                })}
              </div>
            </div>

            {/* 3. Description */}
            {task.description && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <AlignLeft size={14} className="text-muted-foreground" />
                  <span className="text-sm font-medium text-muted-foreground">Description</span>
                </div>
                <div className="text-sm text-muted-foreground leading-relaxed">
                  <MarkdownMessage content={task.description} />
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

    </div>

    {/* Artifact full-content modal — rendered outside the fixed panel so scroll works */}
    {openArtifact && (() => {
      const artifactCfg = getArtifactTypeConfig(openArtifact)
      return (
      <Dialog open onOpenChange={(open) => { if (!open) setOpenArtifact(null) }}>
        <DialogContent className="sm:max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0 z-[60]">
          <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3 flex-shrink-0">
            <span className={cn('w-8 h-8 rounded-md flex items-center justify-center text-base flex-shrink-0', artifactCfg.bg)}>
              {artifactCfg.icon}
            </span>
            <DialogTitle className="text-base font-semibold truncate">{openArtifact.title}</DialogTitle>
            <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded uppercase tracking-wider flex-shrink-0">
              {openArtifact.type_label || openArtifact.artifact_type}
            </span>
          </div>
          <div className="overflow-y-auto px-5 pb-5">
            <ArtifactRenderer
              type={openArtifact.artifact_type_key ?? String(openArtifact.artifact_type)}
              content={openArtifact.content}
            />
          </div>
        </DialogContent>
      </Dialog>
      )
    })()}
    </>
  )
}

// =============================================================================
// READ-ONLY BOARD VIEW — uses groupTasks() for dynamic grouping
// =============================================================================

interface ReadOnlyBoardViewProps {
  tasks: SharedTask[]
  onTaskClick: (task: SharedTask) => void
  propertyDefinitions: PropertyDefinition[]
  viewSettings: ReturnType<typeof getViewSettings>
  primaryPropertyId?: string
  visibleCustomProperties: PropertyDefinition[]
}

function ReadOnlyBoardView({
  tasks,
  onTaskClick,
  propertyDefinitions,
  viewSettings,
  primaryPropertyId,
  visibleCustomProperties,
}: ReadOnlyBoardViewProps) {
  const groups = useMemo(() => {
    return groupTasks({
      tasks,
      groupBy: viewSettings.groupBy,
      propertyDefinitions,
      primaryPropertyId,
    })
  }, [tasks, viewSettings.groupBy, propertyDefinitions, primaryPropertyId])

  const showStatus = viewSettings.properties.status !== false
  const showPriority = viewSettings.properties.priority !== false
  const showDueDate = viewSettings.properties.due_date !== false

  return (
    <div className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks} />
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 pb-8">
        <div className="flex gap-4 min-w-max">
          {groups.map(group => {
            const groupColor = group.color
              || (group.meta?.badgeClass ? undefined : 'var(--muted-foreground)')
            return (
              <div
                key={group.id}
                className="flex-shrink-0 rounded-xl border border-border/40 bg-card/80 backdrop-blur-sm p-3"
                style={{ width: TASK.COLUMN_WIDTH }}
              >
                <div className="flex items-center gap-2 mb-3 px-0.5">
                  {groupColor && (
                    <div className="w-2.5 h-2.5 rounded-md flex-shrink-0" style={{ backgroundColor: groupColor }} />
                  )}
                  <h3 className="text-[13px] font-semibold tracking-tight text-foreground">{group.label}</h3>
                  <span className="text-[11px] text-muted-foreground bg-muted/50 rounded-full px-1.5 py-0.5 tabular-nums">
                    {group.tasks.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.tasks.map(task => {
                    const isDone = task.status === 'done'
                    const statusCfg = getStatusConfig(task.status)
                    return (
                      <div
                        key={task.id}
                        onClick={() => onTaskClick(task)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTaskClick(task) } }}
                        tabIndex={0}
                        role="button"
                        className={cn(
                          'rounded-xl border border-border/40 bg-background p-3 cursor-pointer',
                          'shadow-sm hover:shadow-md transition-shadow',
                          isDone && 'opacity-60',
                        )}
                      >
                        <h4 className={cn(
                          'text-[13px] font-medium text-foreground leading-snug',
                          !viewSettings.compactMode && 'mb-2',
                          isDone && 'line-through text-muted-foreground',
                        )}>
                          {task.title}
                        </h4>
                        {!viewSettings.compactMode && (
                          <div className="flex items-center gap-2 flex-wrap">
                            {showPriority && task.priority && (
                              <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                            )}
                            {showStatus && (
                              <span className={cn('status-badge', statusCfg.badgeClass)}>
                                {statusCfg.label}
                              </span>
                            )}
                            {showDueDate && task.due_date && (
                              <span className="text-xs text-muted-foreground ml-auto">
                                {formatShortDate(task.due_date)}
                              </span>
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
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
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

        // Fetch plot and artifacts in parallel — they are independent
        const [plotData, artifactsData] = await Promise.all([
          api.getSharedPlot(shareToken),
          api.getSharedArtifacts(shareToken),
        ])

        setData(plotData)
        setArtifacts(artifactsData)

        // Set first view as default when switching to views mode
        if (plotData.views?.length > 0) {
          setActiveViewId(plotData.views[0].id)
        }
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

  // Shared views from API
  const sharedViews = useMemo(() => {
    return (data?.views || []) as SharedView[]
  }, [data?.views])

  // Active view
  const activeView = useMemo(() => {
    return sharedViews.find(v => v.id === activeViewId) || sharedViews[0] || null
  }, [sharedViews, activeViewId])

  // Extract property definitions and view settings
  const propertyDefinitions = useMemo(() => data?.plot.property_definitions || [], [data])
  const primaryPropertyId = data?.plot.primary_property_id

  const viewSettings = useMemo(() => getViewSettings(activeView), [activeView])

  const visibleCustomProperties = useMemo(
    () => getVisibleCustomProperties(propertyDefinitions, viewSettings.properties),
    [propertyDefinitions, viewSettings.properties],
  )

  // All tasks sorted by order as base
  const allTasks = useMemo(() => {
    if (!data?.tasks) return []
    return [...data.tasks].sort((a, b) => a.order - b.order)
  }, [data?.tasks])

  // Apply active view's filters & sort
  const viewTasks = useMemo(() => {
    if (!activeView) return allTasks
    const filtered = filterSharedTasks(allTasks, activeView, propertyDefinitions)
    return sortSharedTasks(filtered, activeView, propertyDefinitions)
  }, [allTasks, activeView, propertyDefinitions])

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
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      description: c.description,
    }))
    exportPlotAsCSV(plotLike, tasksLike)
  }, [data, allTasks])

  const handleExportMarkdown = useCallback(() => {
    if (!data) return
    const plotLike = { name: data.plot.name, description: data.plot.description }
    const tasksLike = allTasks.map(c => ({
      title: c.title,
      status: c.status,
      priority: c.priority,
      due_date: c.due_date,
      description: c.description,
    }))
    exportPlotAsMarkdown(plotLike, tasksLike)
  }, [data, allTasks])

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
            <AlertCircle size={32} className="text-muted-foreground" />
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

  // Common view props
  const commonViewProps = {
    tasks: viewTasks,
    onTaskClick: handleTaskClick,
    propertyDefinitions,
    viewSettings,
    primaryPropertyId,
    visibleCustomProperties,
  }

  // Render the active view (for views mode)
  const renderView = () => {
    const layout = activeView?.layout || 'board'
    switch (layout) {
      case 'list':
        return <ReadOnlyListView {...commonViewProps} />
      case 'calendar':
        return <ReadOnlyCalendarView {...commonViewProps} />
      case 'timeline':
        return <ReadOnlyTimelineView {...commonViewProps} />
      case 'grid':
        return <ReadOnlyGridView {...commonViewProps} />
      case 'graph':
        return <ReadOnlyGraphView {...commonViewProps} />
      case 'board':
      default:
        return <ReadOnlyBoardView {...commonViewProps} />
    }
  }

  return (
    <div
      className={cn(
        'flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0',
        // Views with their own scroll/pan (graph, timeline, etc.) need fixed viewport height;
        // outline mode needs min-h-screen so content can push the page taller.
        mode === 'views' ? 'h-screen' : 'min-h-screen',
      )}
    >
      {/* Header */}
      <header className="h-14 border-b border-border flex-shrink-0">
        <div className="page-container h-full flex items-center gap-4">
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
        </div>
      </header>

      {/* Mode toggle bar — full-width, uses outline-section internally */}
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
          <div className="max-w-[1440px] mx-auto h-full">
            <OutlineReadOnly
              data={data}
              artifacts={artifacts}
              onTaskClick={handleTaskClick}
              onUseTemplate={handleFork}
              isForking={isForking}
            />
          </div>
        ) : (
          <div className={cn('mx-auto h-full', activeView?.layout !== 'graph' && 'max-w-[1440px]')}>
            {renderView()}
          </div>
        )}
      </div>

      {/* Task Detail Panel */}
      {selectedTask && (
        <TaskDetailPanel
          task={selectedTask}
          artifacts={artifacts}
          propertyDefinitions={propertyDefinitions}
          onClose={() => setSelectedTask(null)}
        />
      )}

      {/* Simple footer for views mode */}
      {mode === 'views' && (
        <footer className="border-t border-border py-3">
          <div className="page-container text-center">
            <p className="text-xs text-muted-foreground">
              Shared via{' '}
              <Link to="/" className="text-primary hover:underline">
                Plot
              </Link>
            </p>
          </div>
        </footer>
      )}
    </div>
  )
}
