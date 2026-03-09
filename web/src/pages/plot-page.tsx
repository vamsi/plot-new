// =============================================================================
// PLOT PAGE
// Main page for viewing and managing plot tasks
// =============================================================================

import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { usePlotData } from '@/hooks/use-plot-data'
import { useViewManager } from '@/hooks/use-view-manager'
import { AgentSidecar } from '@/components/agent-sidecar'
import type { AgentContext } from '@/components/agent-sidecar'
import { BoardView } from '@/components/plot-views'

const ListView = lazy(() => import('@/components/plot-views/list-view').then(m => ({ default: m.ListView })))
const CalendarView = lazy(() => import('@/components/plot-views/calendar-view').then(m => ({ default: m.CalendarView })))
const TimelineView = lazy(() => import('@/components/plot-views/timeline/timeline-view').then(m => ({ default: m.TimelineView })))
const GridView = lazy(() => import('@/components/plot-views/grid-view').then(m => ({ default: m.GridView })))
const GraphView = lazy(() => import('@/components/plot-views/graph/graph-view').then(m => ({ default: m.GraphView })))
import { OutlineView } from '@/components/outline'
import { InlineTaskDetail } from '@/components/task-detail'
const TaskDetailPanel = lazy(() => import('@/components/task-detail/task-detail-panel').then(m => ({ default: m.TaskDetailPanel })))
import {
  PlotHeader,
  ViewTabs,
  ViewToolbar,
  InsightsPanel,
} from '@/components/plot'

const ShareDialog = lazy(() => import('@/components/plot/share-dialog').then(m => ({ default: m.ShareDialog })))
const PlotSettingsDialog = lazy(() => import('@/components/plot-settings/plot-settings-dialog').then(m => ({ default: m.PlotSettingsDialog })))
const TrashDrawer = lazy(() => import('@/components/plot/trash-drawer').then(m => ({ default: m.TrashDrawer })))
const CommunicationModal = lazy(() => import('@/components/plot/communication-modal').then(m => ({ default: m.CommunicationModal })))
const ArtifactsGalleryDialog = lazy(() => import('@/components/artifacts/artifacts-gallery-dialog').then(m => ({ default: m.ArtifactsGalleryDialog })))
import { Logo } from '@/components/icons'
import { cn } from '@/lib/utils'
import { blockRegistry } from '@/lib/block-registry'
import { AGENT_PANEL, TASK_PANEL } from '@/constants'
import { useMobile } from '@/hooks/use-mobile'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotCollaborationStore } from '@/stores/plot-collaboration-store'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import { useCommentStore } from '@/stores/comment-store'
import { api } from '@/lib/api'
import { useOutlineNotes } from '@/hooks/use-outline-notes'
import { exportPlotAsCSV, exportPlotAsMarkdown } from '@/lib/export'
import { toast } from 'sonner'
import { MessageCircle } from 'lucide-react'
import { useGenerationStore } from '@/stores/generation-store'
import { GenerationBanner } from '@/components/plot/generation-banner'
import { RunView } from '@/components/run-panel'
import { useRunStore } from '@/stores/run-store'
import { CrewBar, CrewMemberPanel } from '@/components/crew'
import { useCrewStore } from '@/stores/crew-store'
import type { Task, Artifact, CommunicationOutput, GenerationDepth } from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

function getPlotDepth(settings?: Record<string, unknown>): GenerationDepth | undefined {
  const classification = settings?.classification as Record<string, unknown> | undefined
  if (!classification) return undefined
  const raw = classification.generation_depth as string | undefined
  if (raw === 'plan' || raw === 'curate' || raw === 'produce') return raw
  return 'plan'
}

// =============================================================================
// LAYOUT COMPONENTS MAP
// =============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LAYOUT_COMPONENTS: Record<string, React.ComponentType<any>> = {
  board: BoardView,
  list: ListView,
  calendar: CalendarView,
  timeline: TimelineView,
  grid: GridView,
  graph: GraphView,
}

/**
 * Resolve a layout key to a view component.
 * Checks the block registry first (for community views), falls back to built-in map.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getLayoutComponent(key: string): React.ComponentType<any> | undefined {
  return blockRegistry.getViewComponent(key) ?? LAYOUT_COMPONENTS[key]
}

// =============================================================================
// COMPONENT
// =============================================================================

export function PlotPage() {
  const { plotId, taskId: routeTaskId } = useParams<{ plotId: string; taskId?: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const containerRef = useRef<HTMLDivElement>(null)
  const withinPlotRef = useRef(false)
  const isMobile = useMobile()
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false)
  const [mobileTaskSheetId, setMobileTaskSheetId] = useState<string | null>(null)

  // Plot data hook
  const {
    plot,
    currentPlot,
    isLoading,
    error,
    tasksComplete,
    totalTasks,
    toggleFavorite,
  } = usePlotData({ plotId })

  // View management hook
  const {
    views,
    activeViewId,
    activeView,
    sortedTasks,
    handleViewSelect,
    handleViewUpdate,
    handleConfigChange,
    handleViewCreate,
    handleViewDelete,
  } = useViewManager({
    plotId,
    tasks: plot?.tasks ?? [],
    serverViews: currentPlot?.views as unknown[] | undefined,
    plotLoaded: currentPlot !== null,
    propertyDefinitions: currentPlot?.property_definitions,
  })

  // UI State
  const [isVisible, setIsVisible] = useState(false)
  const [showAgent, setShowAgent] = useState(true)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showPlotSettings, setShowPlotSettings] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  const [showArtifactsGallery, setShowArtifactsGallery] = useState(false)
  const [agentWidth, setAgentWidth] = useState<number>(AGENT_PANEL.DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null)

  // Task detail panel state
  const [panelTaskId, setPanelTaskId] = useState<string | null>(null)
  const [panelWidth, setPanelWidth] = useState<number>(TASK_PANEL.DEFAULT_WIDTH)
  const [isPanelResizing, setIsPanelResizing] = useState(false)
  const agentPanelRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLElement>(null)

  // Agent context state
  const [agentContext, setAgentContext] = useState<AgentContext>({
    plotId: plotId || '',
    plotName: '',
    taskId: null,
    taskTitle: null,
  })

  // Task-level state for inline detail
  const [taskArtifacts, setTaskArtifacts] = useState<Artifact[]>([])
  const [taskRefreshKey, setTaskRefreshKey] = useState(0)

  // Group-scoped refinement state
  const [groupScope, setGroupScope] = useState<{ slug: string; label: string } | null>(null)
  const [prefillMessage, setPrefillMessage] = useState<string | undefined>()

  // Generation store — detect active generation jobs for this plot.
  // Polling is managed by AppSidebar globally; we just read the store here.
  const activeGenJob = useGenerationStore(s =>
    s.jobs.find(j => j.plot_id === plotId && (j.status === 'pending' || j.status === 'running'))
  )

  // When active generation job completes, refresh plot data
  const prevActiveGenJobRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    const currentId = activeGenJob?.id
    if (prevActiveGenJobRef.current && !currentId) {
      // Job was active, now gone — refresh plot data
      if (plotId) useActivePlotStore.getState().fetchPlot(plotId)
    }
    prevActiveGenJobRef.current = currentId
  }, [activeGenJob?.id, plotId])

  // Outline state
  const viewParam = searchParams.get('view')
  const isOutlineActive = viewParam === 'outline' || viewParam === 'overview'

  // Default to outline view when no view param is specified
  useEffect(() => {
    if (!searchParams.get('view')) {
      setSearchParams({ view: 'outline' }, { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleOutlineSelect = useCallback(() => {
    // Navigate to plot page with outline view (clears any task route)
    const plotRef = currentPlot?.key || plotId
    navigate(`/plots/${plotRef}?view=outline`)
    // Clear task context when switching to outline
    setAgentContext(prev => ({ ...prev, taskId: null, taskTitle: null }))
  }, [currentPlot?.key, plotId, navigate])

  // Outline artifacts
  const {
    artifacts: outlineArtifacts,
    refetchArtifacts: refetchOutlineArtifacts,
  } = useOutlineNotes({
    plotId: plotId || '',
    tasks: plot?.tasks ?? [],
    enabled: isOutlineActive,
  })

  // Trash
  const trashedTasks = useActivePlotStore((s) => s.trashedTasks)
  const fetchTrashedTasks = useActivePlotStore((s) => s.fetchTrashedTasks)

  useEffect(() => {
    if (plotId) {
      fetchTrashedTasks(plotId)
    }
  }, [plotId, fetchTrashedTasks])

  // Insights panel
  const showInsights = useActivePlotStore((s) => s.showInsights)
  const toggleInsights = useActivePlotStore((s) => s.toggleInsights)

  // Communication modal state
  const [commResult, setCommResult] = useState<CommunicationOutput | null>(null)
  const [commLoading, setCommLoading] = useState(false)
  const [commError, setCommError] = useState<string | null>(null)
  const [showCommModal, setShowCommModal] = useState(false)

  // Crew state
  const crewSelectedRole = useCrewStore(s => s.selectedRole)
  const selectCrewRole = useCrewStore(s => s.selectRole)

  const handleCrewMemberClick = useCallback((role: string) => {
    selectCrewRole(crewSelectedRole === role ? null : role)
  }, [crewSelectedRole, selectCrewRole])

  // Run view state
  const [showRunView, setShowRunView] = useState(false)
  const { currentRun, createRun, clearRun } = useRunStore()
  const currentRunRef = useRef(currentRun)
  currentRunRef.current = currentRun

  const handleRun = useCallback(async () => {
    if (!plotId) return
    // Show the view immediately — RunView handles loading state
    setShowRunView(true)
    // If there's already an active run, nothing more to do
    const run = currentRunRef.current
    if (run && !['completed', 'cancelled', 'failed'].includes(run.status)) {
      return
    }
    // Create a new run (plan it) in the background
    createRun(plotId)
  }, [plotId, createRun])

  const handleCommunicate = useCallback(async (type: string) => {
    if (!plotId) return
    setCommResult(null)
    setCommError(null)
    setCommLoading(true)
    setShowCommModal(true)
    try {
      const result = await api.generateCommunication(plotId, { type })
      setCommResult(result)
    } catch {
      setCommError('Failed to generate communication. Try again.')
    } finally {
      setCommLoading(false)
    }
  }, [plotId])

  // Generation depth change handler (self-correction)
  const handleDepthChange = useCallback(async (depth: 'plan' | 'curate' | 'produce') => {
    if (!plotId) return
    try {
      const result = await api.changeGenerationDepth(plotId, depth)
      if (result.status === 'updated') {
        // Refetch plot to get updated settings
        useActivePlotStore.getState().fetchPlot(plotId)
        if (depth === 'produce' && result.hints_added > 0) {
          toast.success(`Switched to Produce mode — ${result.hints_added} artifact hints added. Use "Artifacts" to generate them.`)
        } else {
          toast.success(`Switched to ${depth.charAt(0).toUpperCase() + depth.slice(1)} mode`)
        }
      }
    } catch {
      toast.error('Failed to change generation depth')
    }
  }, [plotId])

  // Group refinement handler
  const handleRefineGroup = useCallback((group: { id: string; label: string; fieldValue?: string }) => {
    const slug = group.fieldValue || group.id
    setGroupScope({ slug, label: group.label })
    setPrefillMessage(`Refine the ${group.label} group: `)
    // Ensure agent sidecar is open and in plot context
    setShowAgent(true)
    setAgentContext(prev => ({ ...prev, taskId: null, taskTitle: null }))
  }, [])

  // Collaborators
  const { collaborators, fetchCollaborators } = usePlotCollaborationStore()

  // Fetch collaborators when plot loads
  useEffect(() => {
    if (plotId) {
      fetchCollaborators(plotId)
    }
  }, [plotId, fetchCollaborators])

  // Sync plot data into agent context
  useEffect(() => {
    if (plot) {
      setAgentContext(prev => ({
        ...prev,
        plotId: plot.id,
        plotName: plot.name,
      }))
    }
  }, [plot?.id, plot?.name])

  // Open task from route param (/plots/:plotId/tasks/:taskId) or legacy ?task= query param
  useEffect(() => {
    const taskRef = routeTaskId || searchParams.get('task')
    if (taskRef && plot?.tasks) {
      // Try matching by task key (e.g. "MC-1") or by UUID
      const task = plot.tasks.find(c => c.key === taskRef || c.id === taskRef)
      if (task) {
        setPanelTaskId(null) // Close panel when navigating to full detail
        setAgentContext(prev => ({ ...prev, taskId: task.id, taskTitle: task.title }))
      }
    } else if (!taskRef) {
      // Clear task context when no task ref in URL
      setAgentContext(prev => prev.taskId ? ({ ...prev, taskId: null, taskTitle: null }) : prev)
    }
  }, [routeTaskId, plot?.tasks]) // eslint-disable-line react-hooks/exhaustive-deps

  // Load artifacts when task context changes
  useEffect(() => {
    if (agentContext.taskId) {
      api.getArtifacts(agentContext.taskId)
        .then(setTaskArtifacts)
        .catch(() => setTaskArtifacts([]))
    } else {
      setTaskArtifacts([])
    }
  }, [agentContext.taskId])

  // Clear crew store on unmount
  useEffect(() => {
    return () => { useCrewStore.getState().clear() }
  }, [])

  // Fade-in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Resize handler for agent panel (always left side)
  // Uses direct DOM mutation during drag to avoid re-rendering the entire tree.
  // Only commits the final width to React state on mouseUp.
  useEffect(() => {
    if (!isResizing) return

    const doc = containerRef.current?.ownerDocument ?? document
    doc.body.style.userSelect = 'none'
    doc.body.style.cursor = 'col-resize'

    const handleMouseMove = (e: MouseEvent) => {
      const panel = agentPanelRef.current
      if (!panel) return
      const clamped = Math.min(AGENT_PANEL.MAX_WIDTH, Math.max(AGENT_PANEL.MIN_WIDTH, e.clientX))
      panel.style.width = `${clamped}px`
    }

    const handleMouseUp = () => {
      const panel = agentPanelRef.current
      if (panel) setAgentWidth(panel.getBoundingClientRect().width)
      setIsResizing(false)
    }

    doc.addEventListener('mousemove', handleMouseMove)
    doc.addEventListener('mouseup', handleMouseUp)
    return () => {
      doc.body.style.userSelect = ''
      doc.body.style.cursor = ''
      doc.removeEventListener('mousemove', handleMouseMove)
      doc.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  // Resize handler for task detail panel (right side)
  // Uses direct DOM mutation during drag to avoid re-rendering the entire tree.
  // Only commits the final width to React state on mouseUp.
  useEffect(() => {
    if (!isPanelResizing) return

    const doc = containerRef.current?.ownerDocument ?? document
    doc.body.style.userSelect = 'none'
    doc.body.style.cursor = 'col-resize'

    const handleMouseMove = (e: MouseEvent) => {
      const container = containerRef.current
      const panel = panelRef.current
      if (!container || !panel) return
      const containerRight = container.getBoundingClientRect().right
      const clamped = Math.min(TASK_PANEL.MAX_WIDTH, Math.max(TASK_PANEL.MIN_WIDTH, containerRight - e.clientX))
      panel.style.width = `${clamped}px`
    }

    const handleMouseUp = () => {
      // Read final width from DOM and commit to state
      const panel = panelRef.current
      if (panel) setPanelWidth(panel.getBoundingClientRect().width)
      setIsPanelResizing(false)
    }

    doc.addEventListener('mousemove', handleMouseMove)
    doc.addEventListener('mouseup', handleMouseUp)
    return () => {
      doc.body.style.userSelect = ''
      doc.body.style.cursor = ''
      doc.removeEventListener('mousemove', handleMouseMove)
      doc.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isPanelResizing])

  // Handlers
  const handleTaskClick = useCallback(
    (taskId: string) => {
      const task = plot?.tasks.find(c => c.id === taskId)
      if (task) {
        if (isMobile) {
          // Mobile: open full-screen sheet
          setMobileTaskSheetId(task.id)
        } else {
          setPanelTaskId(task.id)
        }
        // Don't set agentContext.taskId — panel is a lightweight preview.
        // Sidecar stays in its current mode (plot-level threads).
      }
    },
    [plot?.tasks, isMobile]
  )

  const handlePanelClose = useCallback(() => {
    setPanelTaskId(null)
  }, [])

  const handlePanelExpand = useCallback((taskId: string) => {
    const task = plot?.tasks.find(c => c.id === taskId)
    if (task) {
      setPanelTaskId(null)
      // Only set agent context when expanding to full detail — this is
      // what triggers the sidecar to switch to task-level threads.
      setAgentContext(prev => ({ ...prev, taskId: task.id, taskTitle: task.title }))
      const plotRef = currentPlot?.key || plotId
      navigate(`/plots/${plotRef}/tasks/${task.key}`, { state: { withinPlot: true } })
    }
  }, [plot?.tasks, currentPlot?.key, plotId, navigate])

  useEffect(() => {
    withinPlotRef.current = !!location.state?.withinPlot
  }, [location.state])

  const handleInlineTaskBack = useCallback(() => {
    if (withinPlotRef.current) {
      navigate(-1) // Browser back — restores previous task OR view with ?view= param
    } else {
      // Direct URL entry or external navigation — go to plot root
      const plotRef = currentPlot?.key || plotId
      navigate(`/plots/${plotRef}`, { replace: true })
    }
  }, [currentPlot?.key, plotId, navigate])

  const handleContextChange = useCallback((context: AgentContext) => {
    setAgentContext(context)
    if (!context.taskId) {
      setPanelTaskId(null)
      const plotRef = currentPlot?.key || plotId
      navigate(`/plots/${plotRef}`, { replace: true })
    }
  }, [currentPlot?.key, plotId, navigate])

  const handleLogoClick = useCallback(() => {
    navigate('/')
  }, [navigate])

  // Handle quick task creation (inline input)
  const handleTaskCreate = useCallback(async (_groupId: string, title: string) => {
    if (!plotId) return
    await useActivePlotStore.getState().createTask(plotId, { title })
  }, [plotId])

  // Handle full task creation (modal with all fields)
  const handleTaskCreateFull = useCallback(async (data: { title: string; description?: string; priority?: Task['priority']; status?: Task['status']; due_date?: string }) => {
    if (!plotId) return
    await useActivePlotStore.getState().createTask(plotId, data)
  }, [plotId])

  // Handle task deletion (confirmation is handled at the component level)
  const handleTaskDelete = useCallback(async (taskId: string) => {
    await useActivePlotStore.getState().deleteTask(taskId)
  }, [])

  // Handle custom property value change
  const handlePropertyValueChange = useCallback(async (taskId: string, propertyId: string, data: Record<string, unknown> | null) => {
    if (!data) {
      // Clear
      try {
        await api.clearPropertyValue(taskId, propertyId)
        if (plotId) {
          const tasks = await api.getTasks(plotId)
          useActivePlotStore.getState().setTasks(tasks)
        }
      } catch { /* ignore */ }
    } else if (Array.isArray(data.option_ids)) {
      // Multi-select: use junction table endpoint
      await usePlotConfigStore.getState().setMultiSelectValues(taskId, propertyId, data.option_ids as string[])
    } else {
      await usePlotConfigStore.getState().setPropertyValue(taskId, propertyId, data as { value_option_id?: string; value_text?: string; value_number?: number; value_date?: string; value_bool?: boolean })
    }
    // Refresh timeline so the activity tab picks up property changes
    useCommentStore.getState().refreshTimeline()
  }, [plotId])

  // Handle task update - persist to API
  const handleTaskUpdate = useCallback(async (taskId: string, updates: Partial<Task>) => {
    // Optimistic local update
    useActivePlotStore.getState().updateTask(taskId, updates)

    try {
      await api.updateTask(taskId, updates)
      useCommentStore.getState().refreshTimeline()

      // If status changed, refresh plot to get updated completed_tasks counter
      if ('status' in updates && plotId) {
        const refreshedPlot = await api.getPlot(plotId)
        useActivePlotStore.getState().setCurrentPlot(refreshedPlot)
      }
    } catch {
      // Revert on failure by re-fetching
      if (plotId) {
        const tasks = await api.getTasks(plotId)
        useActivePlotStore.getState().setTasks(tasks)
      }
    }
  }, [plotId])

  // Handle loading state
  if (isLoading) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading plot...</p>
        </div>
      </div>
    )
  }

  // Handle plot not found or error
  if (!plot || error) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-semibold text-foreground mb-2">Plot not found</h1>
          <p className="text-muted-foreground mb-4">
            {error || "The plot you're looking for doesn't exist."}
          </p>
          <button
            onClick={() => navigate('/')}
            className="text-primary hover:underline"
          >
            Go back home
          </button>
        </div>
      </div>
    )
  }

  // Shared AgentSidecar props — used by both desktop aside and mobile Drawer
  const agentSidecarProps = {
    agentContext,
    onContextChange: handleContextChange,
    onHighlightTask: setHighlightedTaskId,
    artifacts: taskArtifacts,
    onTaskUpdated: () => {
      setTaskRefreshKey(k => k + 1)
      if (plotId) {
        api.getTasks(plotId)
          .then(tasks => useActivePlotStore.getState().setTasks(tasks))
          .catch(() => {})
      }
    },
    onArtifactCreated: () => {
      setTaskRefreshKey(k => k + 1)
      if (agentContext.taskId) {
        api.getArtifacts(agentContext.taskId)
          .then(setTaskArtifacts)
          .catch(() => {})
      }
    },
    onArtifactClick: () => {},
    groupScope,
    prefillMessage,
    onGroupScopeClear: () => { setGroupScope(null); setPrefillMessage(undefined) },
  } as const

  const isInlineTaskOpen = !!routeTaskId && !!agentContext.taskId

  // Layout component based on active view's layout
  const LayoutComponent = activeView ? getLayoutComponent(activeView.layout) ?? LAYOUT_COMPONENTS.board : LAYOUT_COMPONENTS.board
  const layoutProps = {
    plotId,
    tasks: sortedTasks,
    onTaskClick: handleTaskClick,
    compactMode: activeView?.config.settings.compactMode ?? false,
    highlightedTaskId,
    onTaskUpdate: handleTaskUpdate,
    onTaskCreate: handleTaskCreate,
    onTaskCreateFull: handleTaskCreateFull,
    onTaskDelete: handleTaskDelete,
    collaborators,
    properties: activeView?.config.settings.properties,
    propertyDefinitions: currentPlot?.property_definitions,
    viewSettings: activeView?.config.settings,
    onPropertyValueChange: handlePropertyValueChange,
    plotStartDate: currentPlot?.start_date,
    onRefineGroup: handleRefineGroup,
  }

  // Graph-specific props — only passed when the active layout is 'graph'
  const graphProps = activeView?.layout === 'graph' ? {
    selectedTaskId: panelTaskId,
    onTaskDeselect: handlePanelClose,
  } : {}

  return (
    <div
      ref={containerRef}
      className={cn(
        'h-dvh flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
    >
      {/* Header */}
      <PlotHeader
        plotName={plot.name}
        icon={currentPlot?.icon}
        tasksComplete={tasksComplete}
        totalTasks={totalTasks}
        isFavorite={currentPlot?.is_favorite ?? false}
        generationDepth={getPlotDepth(currentPlot?.settings)}
        onDepthChange={handleDepthChange}
        onLogoClick={handleLogoClick}
        onFavoriteToggle={() => plotId && toggleFavorite(plotId)}
        onSettings={() => setShowPlotSettings(true)}
        onShare={() => setShowShareDialog(true)}
        onExportCSV={() => exportPlotAsCSV(plot, plot.tasks)}
        onExportMarkdown={() => exportPlotAsMarkdown(plot, plot.tasks)}
        onTrash={() => setShowTrash(true)}
        trashCount={trashedTasks.length}
        onArtifactsGallery={() => setShowArtifactsGallery(true)}
        showInsights={showInsights}
        onToggleInsights={toggleInsights}
        onCommunicate={handleCommunicate}
        onAgents={() => navigate(`/agents?plot_id=${plotId}`)}
        onRun={handleRun}
        onSaveAsTemplate={async () => {
          if (!plotId) return
          try {
            await api.saveAsTemplate(plotId)
            toast.success('Template saved')
          } catch {
            toast.error('Failed to save template')
          }
        }}
      />

      {/* Share Dialog */}
      <Suspense fallback={null}>
        {plotId && (
          <ShareDialog
            open={showShareDialog}
            onOpenChange={setShowShareDialog}
            plotId={plotId}
            plotName={plot.name}
          />
        )}
      </Suspense>

      {/* Communication Modal */}
      <Suspense fallback={null}>
        <CommunicationModal
          open={showCommModal}
          onClose={() => setShowCommModal(false)}
          result={commResult}
          loading={commLoading}
          error={commError}
        />
      </Suspense>

      {/* Plot Settings Dialog */}
      <Suspense fallback={null}>
        {plotId && (
          <PlotSettingsDialog
            open={showPlotSettings}
            onOpenChange={setShowPlotSettings}
            plotId={plotId}
          />
        )}
      </Suspense>

      {/* Trash Drawer */}
      <Suspense fallback={null}>
        {plotId && (
          <TrashDrawer
            open={showTrash}
            onOpenChange={setShowTrash}
            plotId={plotId}
          />
        )}
      </Suspense>

      {/* Artifacts Gallery Dialog */}
      <Suspense fallback={null}>
        {plotId && (
          <ArtifactsGalleryDialog
            open={showArtifactsGallery}
            onOpenChange={setShowArtifactsGallery}
            plotId={plotId}
            tasks={plot.tasks}
          />
        )}
      </Suspense>

      {/* Generation Progress Banner — always visible when active */}
      {plotId && <GenerationBanner plotId={plotId} />}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex">
        {/* ── Desktop: Agent Panel (Left) ── */}
        {!isMobile && (
          showAgent ? (
            <aside ref={agentPanelRef} style={{ width: agentWidth }} className="flex-shrink-0 relative">
              <div
                onMouseDown={() => setIsResizing(true)}
                className={cn(
                  'absolute right-0 top-0 bottom-0 w-1 cursor-col-resize z-10',
                  'hover:bg-primary/40 transition-colors',
                  isResizing && 'bg-primary/40'
                )}
              />
              <AgentSidecar
                {...agentSidecarProps}
                onClose={() => setShowAgent(false)}
                onTaskClick={handleTaskClick}
              />
            </aside>
          ) : (
            <button
              onClick={() => setShowAgent(true)}
              className="flex-shrink-0 w-10 border-r border-border bg-background hover:bg-muted/30 transition-colors flex flex-col items-center pt-3 gap-2 group"
              title="Open Agent"
            >
              <Logo size={16} className="text-muted-foreground group-hover:text-primary transition-colors" />
              <span className="text-[10px] font-medium text-muted-foreground group-hover:text-foreground transition-colors [writing-mode:vertical-lr] tracking-wider">
                Agent
              </span>
            </button>
          )
        )}

        {/* Main View Area */}
        <div className={cn('flex-1 flex overflow-hidden min-w-0', !isMobile && showInsights && 'mr-0')}>
          {/* Content column */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0">
            {showRunView ? (
              <RunView onBack={() => {
                setShowRunView(false)
                if (currentRun && ['completed', 'cancelled', 'failed'].includes(currentRun.status)) clearRun()
              }} />
            ) : isInlineTaskOpen ? (
              <InlineTaskDetail
                taskId={agentContext.taskId!}
                refreshKey={taskRefreshKey}
                onBack={handleInlineTaskBack}
                onTaskClick={handleTaskClick}
                onTaskUpdated={() => {
                  if (plotId) {
                    api.getTasks(plotId)
                      .then(tasks => useActivePlotStore.getState().setTasks(tasks))
                      .catch(() => {})
                  }
                }}
                onArtifactCreated={() => {
                  if (agentContext.taskId) {
                    api.getArtifacts(agentContext.taskId)
                      .then(setTaskArtifacts)
                      .catch(() => {})
                  }
                }}
                propertyDefinitions={currentPlot?.property_definitions}
                onPropertyValueChange={handlePropertyValueChange}
                plotId={plotId}
                collaborators={collaborators}
              />
            ) : (
              <>
                {/* View bar — tabs + tools */}
                <div className="flex items-center gap-2 border-b border-border px-3 md:px-5 bg-background h-12 flex-shrink-0 overflow-x-auto scrollbar-hide">
                  <ViewTabs
                    views={views}
                    activeViewId={activeViewId}
                    onViewSelect={(viewId) => {
                      if (isOutlineActive) {
                        setSearchParams(prev => {
                          prev.delete('view')
                          return prev
                        })
                      }
                      handleViewSelect(viewId)
                    }}
                    onViewUpdate={handleViewUpdate}
                    onViewCreate={handleViewCreate}
                    onViewDelete={handleViewDelete}
                    isOutlineActive={isOutlineActive}
                    onOutlineSelect={handleOutlineSelect}
                  />
                  {activeView && !isOutlineActive && (
                    <div className="ml-auto flex-shrink-0">
                      <ViewToolbar
                        config={activeView.config}
                        onConfigChange={handleConfigChange}
                        resultCount={sortedTasks.length}
                        totalCount={plot.tasks.length}
                        propertyDefinitions={currentPlot?.property_definitions}
                      />
                    </div>
                  )}
                </div>

                {/* Content area */}
                {isOutlineActive ? (
                  <div className="flex-1 overflow-hidden relative bg-background-secondary">
                    <OutlineView
                      plotId={plotId!}
                      plot={currentPlot!}
                      tasks={plot.tasks}
                      artifacts={outlineArtifacts}
                      onTaskClick={handleTaskClick}
                      onArtifactsChanged={refetchOutlineArtifacts}
                      onTaskUpdate={handleTaskUpdate}
                    />
                  </div>
                ) : (
                  <div className="flex-1 overflow-hidden bg-background-secondary">
                    <Suspense fallback={null}>
                      <LayoutComponent {...layoutProps} {...graphProps} />
                    </Suspense>
                  </div>
                )}
              </>
            )}

            {/* ── Crew Bar + Panel (Bottom) ── */}
            {plotId && !isMobile && (
              <>
                {crewSelectedRole && (
                  <CrewMemberPanel
                    plotId={plotId}
                    role={crewSelectedRole}
                    onClose={() => selectCrewRole(null)}
                  />
                )}
                <div className="border-t border-border flex-shrink-0">
                  <CrewBar plotId={plotId} onMemberClick={handleCrewMemberClick} />
                </div>
              </>
            )}
          </div>

          {/* ── Desktop: Task Detail Panel (Right) ── */}
          {!isMobile && panelTaskId && !isInlineTaskOpen && (
            <aside
              ref={panelRef}
              style={{ width: panelWidth, contain: 'layout paint' }}
              className="flex-shrink-0 border-l border-border bg-background flex flex-col overflow-hidden relative animate-in slide-in-from-right-4 duration-200"
            >
              <Suspense fallback={null}>
                <TaskDetailPanel
                  taskId={panelTaskId}
                  onClose={handlePanelClose}
                  onExpand={handlePanelExpand}
                  onTaskClick={handleTaskClick}
                  onTaskUpdate={handleTaskUpdate}
                  onResizeStart={() => setIsPanelResizing(true)}
                  propertyDefinitions={currentPlot?.property_definitions}
                  onPropertyValueChange={handlePropertyValueChange}
                  plotId={plotId}
                  collaborators={collaborators}
                />
              </Suspense>
            </aside>
          )}
        </div>

        {/* ── Desktop: Insights Panel (Right) ── */}
        {!isMobile && showInsights && (
          <aside className="w-80 flex-shrink-0 border-l border-border bg-background overflow-hidden">
            <InsightsPanel
              tasks={plot.tasks}
              risks={plot.risks}
              score={currentPlot?.plot_score ?? undefined}
              plotId={plotId}
            />
          </aside>
        )}
      </div>

      {/* ── Mobile: Floating Agent button ── */}
      {isMobile && !isInlineTaskOpen && (
        <button
          onClick={() => setMobileAgentOpen(true)}
          className="fixed right-5 z-40 w-12 h-12 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center"
          style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          aria-label="Open agent chat"
        >
          <MessageCircle className="w-5 h-5" />
        </button>
      )}

      {/* ── Mobile: Agent Drawer (bottom sheet) ── */}
      {isMobile && (
        <Drawer open={mobileAgentOpen} onOpenChange={setMobileAgentOpen}>
          <DrawerContent className="h-[70dvh] max-h-[70dvh]">
            <DrawerTitle className="sr-only">Agent chat</DrawerTitle>
            <AgentSidecar
              {...agentSidecarProps}
              onClose={() => setMobileAgentOpen(false)}
              onTaskClick={(id) => { handleTaskClick(id); setMobileAgentOpen(false) }}
            />
          </DrawerContent>
        </Drawer>
      )}

      {/* ── Mobile: Task Detail Sheet (full-screen from right) ── */}
      {isMobile && (
        <Sheet open={!!mobileTaskSheetId} onOpenChange={(open) => { if (!open) setMobileTaskSheetId(null) }}>
          <SheetContent side="right" showCloseButton={false} className="w-full sm:max-w-full p-0">
            <SheetTitle className="sr-only">Task details</SheetTitle>
            {mobileTaskSheetId && (
              <Suspense fallback={null}>
                <TaskDetailPanel
                  taskId={mobileTaskSheetId}
                  onClose={() => setMobileTaskSheetId(null)}
                  onExpand={handlePanelExpand}
                  onTaskClick={(id) => setMobileTaskSheetId(id)}
                  onTaskUpdate={handleTaskUpdate}
                  onResizeStart={() => {}}
                  propertyDefinitions={currentPlot?.property_definitions}
                  onPropertyValueChange={handlePropertyValueChange}
                  plotId={plotId}
                  collaborators={collaborators}
                />
              </Suspense>
            )}
          </SheetContent>
        </Sheet>
      )}

      {/* ── Mobile: Insights Sheet ── */}
      {isMobile && (
        <Sheet open={showInsights} onOpenChange={toggleInsights}>
          <SheetContent side="right" showCloseButton className="w-full sm:max-w-full p-0">
            <SheetTitle className="sr-only">Insights</SheetTitle>
            <InsightsPanel
              tasks={plot.tasks}
              risks={plot.risks}
              score={currentPlot?.plot_score ?? undefined}
              plotId={plotId}
            />
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
