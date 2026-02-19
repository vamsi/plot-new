// =============================================================================
// PLAN PAGE
// Main workspace for viewing and managing plan tasks
// =============================================================================

import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { usePlanData } from '@/hooks/use-plan-data'
import { useViewManager } from '@/hooks/use-view-manager'
import { AgentSidecar } from '@/components/agent-sidecar'
import type { AgentContext } from '@/components/agent-sidecar'
import { BoardView, ListView, CalendarView, TimelineView, GridView } from '@/components/plan-views'
import { OutlineView } from '@/components/outline'
import { InlineTaskDetail } from '@/components/task-detail'
import {
  PlanHeader,
  PlanSettingsDialog,
  ShareDialog,
  ViewTabs,
  ViewToolbar,
  InsightsPanel,
} from '@/components/plan'
import { Logo, SparkIcon } from '@/components/icons'
import { BarChart3 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AGENT_PANEL } from '@/constants'
import { usePlanStore } from '@/stores/plan-store'
import { api } from '@/lib/api'
import { useOutlineNotes } from '@/hooks/use-outline-notes'
import { exportPlanAsCSV, exportPlanAsMarkdown } from '@/lib/export'
import type { Task, Attachment } from '@/types'

// =============================================================================
// LAYOUT COMPONENTS MAP
// =============================================================================

const LAYOUT_COMPONENTS = {
  board: BoardView,
  list: ListView,
  calendar: CalendarView,
  timeline: TimelineView,
  grid: GridView,
} as const

// =============================================================================
// COMPONENT
// =============================================================================

export function PlanPage() {
  const { planId } = useParams<{ planId: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const containerRef = useRef<HTMLDivElement>(null)

  // Plan data hook
  const {
    plan,
    currentPlan,
    isLoading,
    error,
    tasksComplete,
    totalTasks,
    toggleFavorite,
  } = usePlanData({ planId })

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
    planId,
    tasks: plan?.tasks ?? [],
    phases: plan?.phases ?? [],
    serverViews: currentPlan?.views as unknown[] | undefined,
    planLoaded: currentPlan !== null,
    propertyDefinitions: currentPlan?.property_definitions,
  })

  // UI State
  const [isVisible, setIsVisible] = useState(false)
  const [showAgent, setShowAgent] = useState(true)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showPlanSettings, setShowPlanSettings] = useState(false)
  const [agentWidth, setAgentWidth] = useState<number>(AGENT_PANEL.DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null)

  // Agent context state
  const [agentContext, setAgentContext] = useState<AgentContext>({
    planId: planId || '',
    planName: '',
    taskId: null,
    taskTitle: null,
  })

  // Task-level state for inline detail
  const [taskAttachments, setTaskAttachments] = useState<Attachment[]>([])
  const [taskRefreshKey, setTaskRefreshKey] = useState(0)

  // Batch attachment generation state
  const [showBatchProgress, setShowBatchProgress] = useState(false)

  const hasAttachmentHints = (plan?.tasks ?? []).some((c: Task) => {
    const suggestions = c.ai_suggestions || {}
    const hints = (suggestions as Record<string, unknown>).attachment_hints
    return Array.isArray(hints) && hints.length > 0
  })

  const handleGenerateDeliverables = useCallback(async () => {
    if (!planId) return
    try {
      const result = await api.startBatchAttachments(planId)
      if (result.status === 'no_hints') return
      setShowBatchProgress(true)
    } catch (err) {
      console.error('Failed to start batch attachment generation:', err)
    }
  }, [planId])

  // Stable callback for batch completion — no inline arrow to avoid useEffect loop
  const handleBatchComplete = useCallback(() => {
    if (planId) usePlanStore.getState().fetchPlan(planId)
  }, [planId])

  // Outline state
  const notesEnabled = !!((currentPlan?.settings as Record<string, unknown> | undefined)?.outline_notes_enabled ?? (currentPlan?.settings as Record<string, unknown> | undefined)?.overview_enabled)
  const viewParam = searchParams.get('view')
  const isOutlineActive = viewParam === 'outline' || viewParam === 'overview'

  // Default to outline view when no view param is specified
  useEffect(() => {
    if (!searchParams.get('view')) {
      setSearchParams({ view: 'outline' }, { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleOutlineSelect = useCallback(() => {
    setSearchParams(prev => {
      prev.set('view', 'outline')
      prev.delete('task')
      return prev
    })
    // Clear task context when switching to outline
    setAgentContext(prev => ({ ...prev, taskId: null, taskTitle: null }))
  }, [setSearchParams])

  // Outline notes hook
  const {
    attachments: outlineAttachments,
    saveContent: saveOutlineNotesContent,
  } = useOutlineNotes({
    planId: planId || '',
    tasks: plan?.tasks ?? [],
    enabled: notesEnabled && isOutlineActive,
  })

  // Insights panel
  const showInsights = usePlanStore((s) => s.showInsights)
  const toggleInsights = usePlanStore((s) => s.toggleInsights)

  // Collaborators
  const { collaborators, fetchCollaborators } = usePlanStore()

  // Fetch collaborators when plan loads
  useEffect(() => {
    if (planId) {
      fetchCollaborators(planId)
    }
  }, [planId, fetchCollaborators])

  // Sync plan data into agent context
  useEffect(() => {
    if (plan) {
      setAgentContext(prev => ({
        ...prev,
        planId: plan.id,
        planName: plan.name,
      }))
    }
  }, [plan?.id, plan?.name])

  // Read ?task= query param on mount to open task inline
  useEffect(() => {
    const taskParam = searchParams.get('task')
    if (taskParam && plan?.tasks) {
      const task = plan.tasks.find(c => c.id === taskParam)
      if (task) {
        setAgentContext(prev => ({ ...prev, taskId: task.id, taskTitle: task.title }))
      }
    }
  }, [plan?.tasks]) // eslint-disable-line react-hooks/exhaustive-deps

  // Load attachments when task context changes
  useEffect(() => {
    if (agentContext.taskId) {
      api.getAttachments(agentContext.taskId)
        .then(setTaskAttachments)
        .catch(() => setTaskAttachments([]))
    } else {
      setTaskAttachments([])
    }
  }, [agentContext.taskId])

  // Fade-in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Resize handler for agent panel (always left side)
  useEffect(() => {
    if (!isResizing) return

    const doc = containerRef.current?.ownerDocument ?? document
    doc.body.style.userSelect = 'none'

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX
      setAgentWidth(Math.min(AGENT_PANEL.MAX_WIDTH, Math.max(AGENT_PANEL.MIN_WIDTH, newWidth)))
    }

    const handleMouseUp = () => setIsResizing(false)

    doc.addEventListener('mousemove', handleMouseMove)
    doc.addEventListener('mouseup', handleMouseUp)
    return () => {
      doc.body.style.userSelect = ''
      doc.removeEventListener('mousemove', handleMouseMove)
      doc.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  // Handlers
  const handleTaskClick = useCallback(
    (taskId: string) => {
      // Find the task to get its title
      const task = plan?.tasks.find(c => c.id === taskId)
      if (task) {
        setAgentContext(prev => ({ ...prev, taskId: task.id, taskTitle: task.title }))
        // Update query param
        setSearchParams(prev => {
          prev.set('task', taskId)
          return prev
        })
      }
    },
    [plan?.tasks, setSearchParams]
  )

  const handleInlineTaskBack = useCallback(() => {
    setAgentContext(prev => ({ ...prev, taskId: null, taskTitle: null }))
    setSearchParams(prev => {
      prev.delete('task')
      return prev
    })
  }, [setSearchParams])

  const handleContextChange = useCallback((context: AgentContext) => {
    setAgentContext(context)
    if (!context.taskId) {
      setSearchParams(prev => {
        prev.delete('task')
        return prev
      })
    }
  }, [setSearchParams])

  const handleLogoClick = useCallback(() => {
    navigate('/')
  }, [navigate])

  // Handle quick task creation (inline input)
  const handleTaskCreate = useCallback(async (phaseId: string, title: string) => {
    if (!planId) return
    await usePlanStore.getState().createTask(planId, { title, phase_id: phaseId })
  }, [planId])

  // Handle full task creation (modal with all fields)
  const handleTaskCreateFull = useCallback(async (data: { title: string; description?: string; phase_id?: string; priority?: Task['priority']; status?: Task['status']; due_date?: string; budget?: number }) => {
    if (!planId) return
    await usePlanStore.getState().createTask(planId, data)
  }, [planId])

  // Handle task deletion (confirmation is handled at the component level)
  const handleTaskDelete = useCallback(async (taskId: string) => {
    await usePlanStore.getState().deleteTask(taskId)
  }, [])

  // Handle custom property value change
  const handlePropertyValueChange = useCallback(async (taskId: string, propertyId: string, data: Record<string, unknown> | null) => {
    if (!data) {
      // Clear
      try {
        await api.clearPropertyValue(taskId, propertyId)
        if (planId) {
          const tasks = await api.getTasks(planId)
          usePlanStore.getState().setTasks(tasks)
        }
      } catch { /* ignore */ }
    } else if (Array.isArray(data.option_ids)) {
      // Multi-select: use junction table endpoint
      await usePlanStore.getState().setMultiSelectValues(taskId, propertyId, data.option_ids as string[])
    } else {
      await usePlanStore.getState().setPropertyValue(taskId, propertyId, data as { value_option_id?: string; value_text?: string; value_number?: number; value_date?: string; value_bool?: boolean })
    }
  }, [planId])

  // Handle task update - persist to API
  const handleTaskUpdate = useCallback(async (taskId: string, updates: Partial<Task>) => {
    // Optimistic local update
    usePlanStore.getState().updateTask(taskId, updates)

    try {
      await api.updateTask(taskId, updates)

      // If is_done changed, refresh plan to get updated completed_tasks counter
      if ('is_done' in updates && planId) {
        const refreshedPlan = await api.getPlan(planId)
        usePlanStore.getState().setCurrentPlan(refreshedPlan)
      }
    } catch {
      // Revert on failure by re-fetching
      if (planId) {
        const tasks = await api.getTasks(planId)
        usePlanStore.getState().setTasks(tasks)
      }
    }
  }, [planId])

  // Handle loading state
  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading plan...</p>
        </div>
      </div>
    )
  }

  // Handle plan not found or error
  if (!plan || error) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-2xl font-semibold text-foreground mb-2">Plan not found</h1>
          <p className="text-muted-foreground mb-4">
            {error || "The plan you're looking for doesn't exist."}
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

  const isInlineTaskOpen = !!agentContext.taskId

  // Layout component based on active view's layout
  const LayoutComponent = activeView ? LAYOUT_COMPONENTS[activeView.layout] : LAYOUT_COMPONENTS.board
  const layoutProps = {
    planId,
    phases: plan.phases,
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
    propertyDefinitions: currentPlan?.property_definitions,
    viewSettings: activeView?.config.settings,
    onPropertyValueChange: handlePropertyValueChange,
    planStartDate: currentPlan?.start_date,
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'h-screen flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
    >
      {/* Header */}
      <PlanHeader
        planName={plan.name}
        icon={currentPlan?.icon}
        tasksComplete={tasksComplete}
        totalTasks={totalTasks}
        isFavorite={currentPlan?.is_favorite ?? false}
        onLogoClick={handleLogoClick}
        onFavoriteToggle={() => planId && toggleFavorite(planId)}
        onSettings={() => setShowPlanSettings(true)}
        onShare={() => setShowShareDialog(true)}
        onExportCSV={() => exportPlanAsCSV(plan, plan.tasks, plan.phases)}
        onExportMarkdown={() => exportPlanAsMarkdown(plan, plan.tasks, plan.phases)}
      />

      {/* Share Dialog */}
      {planId && (
        <ShareDialog
          open={showShareDialog}
          onOpenChange={setShowShareDialog}
          planId={planId}
          planName={plan.name}
        />
      )}

      {/* Plan Settings Dialog */}
      {planId && (
        <PlanSettingsDialog
          open={showPlanSettings}
          onOpenChange={setShowPlanSettings}
          planId={planId}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex">
        {/* Agent Panel (Left) */}
        {showAgent ? (
          <aside style={{ width: agentWidth }} className="flex-shrink-0 relative">
            {/* Resize Handle */}
            <div
              onMouseDown={() => setIsResizing(true)}
              className={cn(
                'absolute right-0 top-0 bottom-0 w-1 cursor-col-resize z-10',
                'hover:bg-primary/40 transition-colors',
                isResizing && 'bg-primary/40'
              )}
            />
            <AgentSidecar
              onClose={() => setShowAgent(false)}
              agentContext={agentContext}
              onContextChange={handleContextChange}
              onHighlightTask={setHighlightedTaskId}
              onTaskClick={handleTaskClick}
              attachments={taskAttachments}
              onTaskUpdated={() => {
                setTaskRefreshKey(k => k + 1)
                if (planId) {
                  api.getTasks(planId)
                    .then(tasks => usePlanStore.getState().setTasks(tasks))
                    .catch(() => {})
                }
              }}
              onAttachmentCreated={() => {
                setTaskRefreshKey(k => k + 1)
                if (agentContext.taskId) {
                  api.getAttachments(agentContext.taskId)
                    .then(setTaskAttachments)
                    .catch(() => {})
                }
              }}
              onAttachmentClick={() => {
                // Could open attachment in the inline task detail's attachments tray
              }}
              showBatchProgress={showBatchProgress}
              onBatchClose={() => setShowBatchProgress(false)}
              onBatchComplete={handleBatchComplete}
            />
          </aside>
        ) : (
          /* Collapsed agent rail — vertical strip to reopen */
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
        )}

        {/* Main View Area */}
        <div className={cn('flex-1 flex flex-col overflow-hidden min-w-0', showInsights && 'mr-0')}>
          {isInlineTaskOpen ? (
            /* Inline Task Detail */
            <InlineTaskDetail
              taskId={agentContext.taskId!}
              refreshKey={taskRefreshKey}
              onBack={handleInlineTaskBack}
              onTaskUpdated={() => {
                // Refresh plan tasks
                if (planId) {
                  api.getTasks(planId)
                    .then(tasks => usePlanStore.getState().setTasks(tasks))
                    .catch(() => {})
                }
              }}
              onAttachmentCreated={() => {
                if (agentContext.taskId) {
                  api.getAttachments(agentContext.taskId)
                    .then(setTaskAttachments)
                    .catch(() => {})
                }
              }}
              propertyDefinitions={currentPlan?.property_definitions}
              onPropertyValueChange={handlePropertyValueChange}
              planId={planId}
              collaborators={collaborators}
            />
          ) : (
            <>
              {/* View bar — tabs + tools in one row */}
              <div className="flex items-center gap-4 border-b border-border px-5 bg-background h-12 flex-shrink-0">
                <ViewTabs
                  views={views}
                  activeViewId={activeViewId}
                  onViewSelect={(viewId) => {
                    // Clear outline param when selecting a regular view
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
                  <div className="flex-shrink-0">
                    <ViewToolbar
                      phases={plan.phases}
                      config={activeView.config}
                      onConfigChange={handleConfigChange}
                      resultCount={sortedTasks.length}
                      totalCount={plan.tasks.length}
                      propertyDefinitions={currentPlan?.property_definitions}
                    />
                  </div>
                )}
                <div className="ml-auto flex-shrink-0 flex items-center gap-1">
                  {hasAttachmentHints && !showBatchProgress && (
                    <button
                      onClick={handleGenerateDeliverables}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <SparkIcon size={13} />
                      Generate Deliverables
                    </button>
                  )}
                  <button
                    onClick={toggleInsights}
                    className={cn(
                      'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors',
                      showInsights
                        ? 'bg-muted text-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
                    )}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    Insights
                  </button>
                </div>
              </div>

              {/* Content area */}
              {isOutlineActive ? (
                <div className="flex-1 overflow-hidden relative">
                  <OutlineView
                    planId={planId!}
                    plan={currentPlan!}
                    tasks={plan.tasks}
                    attachments={outlineAttachments}
                    notesEnabled={notesEnabled}
                    initialContent={currentPlan?.overview_html || ''}
                    initialBlob={currentPlan?.overview_blob}
                    onContentChange={saveOutlineNotesContent}
                    onTaskClick={handleTaskClick}
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-hidden">
                  <LayoutComponent {...layoutProps} />
                </div>
              )}
            </>
          )}
        </div>

        {/* Insights Panel (Right) */}
        {showInsights && (
          <aside className="w-72 flex-shrink-0 border-l border-border bg-background overflow-hidden">
            <InsightsPanel
              phases={plan.phases}
              tasks={plan.tasks}
              budgetItems={plan.budgetItems}
              risks={plan.risks}
              totalBudget={plan.totalBudget}
              score={currentPlan?.plan_score ?? undefined}
            />
          </aside>
        )}

      </div>

    </div>
  )
}
