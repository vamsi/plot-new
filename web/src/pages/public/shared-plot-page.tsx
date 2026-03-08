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
import { Download, Table, FileCode, X, AlertCircle } from 'lucide-react'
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
import { TaskDetailContent, ArtifactDialog } from './read-only-task-detail'
import { ReadOnlyPropertyValue } from './read-only-property-value'
import { groupTasks, formatShortDate, comparePropertyValues } from '@/components/plot-views/shared/utils'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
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
// TASK DETAIL PANEL — full-page overlay (used for non-graph views)
// =============================================================================

interface TaskDetailPanelProps {
  task: SharedTask
  artifacts: SharedArtifact[]
  propertyDefinitions: PropertyDefinition[]
  onClose: () => void
}

function TaskDetailPanel({ task, artifacts, propertyDefinitions, onClose }: TaskDetailPanelProps) {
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
            <div className="p-6">
              <TaskDetailContent
                task={task}
                artifacts={artifacts}
                propertyDefinitions={propertyDefinitions}
                onArtifactOpen={setOpenArtifact}
              />
            </div>
          </ScrollArea>
        </div>
      </div>

      <ArtifactDialog artifact={openArtifact} onClose={() => setOpenArtifact(null)} />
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

/** Max custom properties shown inline before collapsing (matches authenticated board) */
const MAX_VISIBLE_CARD_PROPS = 3

/**
 * Build a flat list of visible property entries for a board card,
 * mirroring the authenticated card's rendering order:
 * system props (priority, due_date) first, then custom props.
 * Status is excluded (redundant with column grouping).
 */
function getCardPropertyEntries(
  task: SharedTask,
  viewSettings: ReturnType<typeof getViewSettings>,
  visibleCustomProperties: PropertyDefinition[],
) {
  const entries: Array<{ key: string; render: React.ReactNode }> = []

  // System: status + priority + due date combined into one compact row
  // (matches authenticated card's rendering where system props share a row)
  const showStatus = viewSettings.properties.status !== false && viewSettings.groupBy !== 'status'
  const showPriority = viewSettings.properties.priority !== false && !!task.priority
  const showDueDate = viewSettings.properties.due_date !== false && !!task.due_date

  if (showStatus || showPriority || showDueDate) {
    const statusCfg = getStatusConfig(task.status)
    const priorityCfg = showPriority ? getPriorityConfig(task.priority) : null
    entries.push({
      key: 'sys:row',
      render: (
        <span className="flex items-center gap-2 flex-wrap">
          {showStatus && (
            <span className={cn('status-badge', statusCfg.badgeClass)}>{statusCfg.label}</span>
          )}
          {showPriority && (
            <span className="flex items-center gap-1">
              <span className={cn('priority-dot', `priority-dot-${task.priority}`)} />
              <span className="text-xs text-muted-foreground capitalize">{priorityCfg?.label}</span>
            </span>
          )}
          {showDueDate && (
            <span className="text-xs text-muted-foreground ml-auto">{formatShortDate(task.due_date!)}</span>
          )}
        </span>
      ),
    })
  }

  // Custom properties
  for (const pd of visibleCustomProperties) {
    const pv = task.properties?.[pd.id]
    if (!pv) continue
    entries.push({
      key: pd.id,
      render: <ReadOnlyPropertyValue value={pv} definition={pd} />,
    })
  }

  return entries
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

  return (
    <div className="h-full flex flex-col">
      <ViewInfoBar tasks={tasks} />
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 pb-8">
        <div className="flex gap-4 min-w-max">
          {groups.map(group => {
            const groupColor = group.color
              || (group.meta?.badgeClass ? undefined : 'var(--muted-foreground)')
            // Only apply tinted backgrounds when color is a real hex value
            // (not a CSS variable like 'var(--muted-foreground)' where appending '0A' is invalid)
            const isHexColor = groupColor?.startsWith('#')
            return (
              <div
                key={group.id}
                className={cn(
                  'flex-shrink-0 rounded-xl border border-border/40 p-3',
                  !isHexColor && 'bg-card/80 backdrop-blur-sm',
                )}
                style={{
                  width: TASK.COLUMN_WIDTH,
                  ...(isHexColor ? {
                    backgroundColor: `${groupColor}0A`,
                    borderColor: `${groupColor}25`,
                  } : {}),
                }}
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
                    const entries = getCardPropertyEntries(task, viewSettings, visibleCustomProperties)
                    const inlineProps = entries.slice(0, MAX_VISIBLE_CARD_PROPS)
                    const overflowCount = Math.max(0, entries.length - MAX_VISIBLE_CARD_PROPS)
                    return (
                      <div
                        key={task.id}
                        onClick={() => onTaskClick(task)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTaskClick(task) } }}
                        tabIndex={0}
                        role="button"
                        className={cn(
                          'task-card cursor-pointer overflow-hidden rounded-xl',
                          isDone && 'task-done',
                        )}
                      >
                        <h4 className={cn(
                          'task-title leading-snug text-truncate-2',
                          inlineProps.length > 0 && !viewSettings.compactMode && 'mb-3',
                          isDone && 'task-title-done',
                        )}>
                          {task.title}
                        </h4>
                        {!viewSettings.compactMode && inlineProps.length > 0 && (
                          <div className="space-y-1">
                            {inlineProps.map(entry => (
                              <div key={entry.key}>{entry.render}</div>
                            ))}
                            {overflowCount > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground inline-block">
                                +{overflowCount} more
                              </span>
                            )}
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
    if (!api.isAuthenticated()) {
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
  }, [shareToken, navigate])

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
      <div className="min-h-dvh flex items-center justify-center bg-background">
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
      <div className="min-h-dvh flex items-center justify-center bg-background">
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
        return <ReadOnlyGraphView {...commonViewProps} artifacts={artifacts} />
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
        // outline mode needs min-h-dvh so content can push the page taller.
        mode === 'views' ? 'h-dvh' : 'min-h-dvh',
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
