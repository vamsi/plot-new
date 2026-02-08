// =============================================================================
// PLAN PAGE
// Main workspace for viewing and managing plan tasks
// =============================================================================

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { AgentSidecar } from '@/components/agent-sidecar'
import { BoardView, ListView, CalendarView, TimelineView, GridView } from '@/components/plan-views'
import {
  PlanHeader,
  ShareDialog,
  ViewTabs,
  InsightsPanel,
  ViewToolbar,
  filterCards,
  sortCards,
  createDefaultViews,
  DEFAULT_VIEW_CONFIG,
  type View,
  type ViewConfig,
} from '@/components/plan'
import { cn } from '@/lib/utils'
import { AGENT_PANEL, INSIGHTS_PANEL } from '@/constants'
import { usePlanStore } from '@/stores/plan-store'
import { usePreferencesStore } from '@/stores/preferences-store'
import type { LayoutType } from '@/types'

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
  const { workspaceSlug } = useWorkspace()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  // Plan store - use selectors for stable references
  const currentPlan = usePlanStore((state) => state.currentPlan)
  const cards = usePlanStore((state) => state.cards)
  const isLoading = usePlanStore((state) => state.isLoading)
  const error = usePlanStore((state) => state.error)
  const fetchPlan = usePlanStore((state) => state.fetchPlan)
  const clearCurrentPlan = usePlanStore((state) => state.clearCurrentPlan)
  const agentPosition = usePreferencesStore((state) => state.agentPosition)

  // Ref to track the current planId being fetched (prevents duplicate calls)
  const fetchedPlanIdRef = useRef<string | null>(null)

  // Fetch plan from API
  useEffect(() => {
    if (planId && workspaceSlug && fetchedPlanIdRef.current !== planId) {
      fetchedPlanIdRef.current = planId
      fetchPlan(workspaceSlug, planId)
    }
    return () => {
      clearCurrentPlan()
      fetchedPlanIdRef.current = null
    }
  }, [planId, workspaceSlug, fetchPlan, clearCurrentPlan])

  // Redirect to generating page if plan is still being generated
  useEffect(() => {
    if (currentPlan?.status === 'generating' && planId) {
      navigate(`/${workspaceSlug}/plans/${planId}/generating`, { replace: true })
    }
  }, [currentPlan?.status, planId, workspaceSlug, navigate])

  // Build plan object - use API data for plan metadata, cards from API, demo data for other visuals
  const plan = useMemo(() => {
    if (!currentPlan) return null
    return {
      ...currentPlan,
      // Map API phases (slug) to frontend format (id)
      phases: (currentPlan.phases || []).map((p: { slug: string; name: string; color?: string; order?: number }) => ({
        id: p.slug,
        name: p.name,
        color: p.color || '#3B82F6',
        weeks: '',
        progress: 0,
      })),
      cards: cards,
      budgetItems: [],
      risks: currentPlan.risks || [],
      totalBudget: currentPlan.total_budget ?? 0,
    }
  }, [currentPlan, cards])

  // All views (default + custom)
  const [views, setViews] = useState<View[]>(createDefaultViews)

  // Active view ID from URL, default to first view
  const viewIdParam = searchParams.get('view')
  const activeViewId = views.find(v => v.id === viewIdParam)?.id ?? views[0]?.id ?? 'view-board'

  // Get active view
  const activeView = views.find(v => v.id === activeViewId) ?? views[0]

  // UI State
  const [isVisible, setIsVisible] = useState(false)
  const [showInsights, setShowInsights] = useState(false)
  const [showAgent, setShowAgent] = useState(true)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [agentWidth, setAgentWidth] = useState<number>(AGENT_PANEL.DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null)

  // Select a view
  const handleViewSelect = useCallback((viewId: string) => {
    setSearchParams({ view: viewId }, { replace: true })
  }, [setSearchParams])

  // Update a view (layout, name, config, etc.)
  const handleViewUpdate = useCallback((viewId: string, updates: Partial<View>) => {
    setViews(prev => prev.map(v =>
      v.id === viewId ? { ...v, ...updates } : v
    ))
  }, [])

  // Update current view's config (from toolbar)
  const handleConfigChange = useCallback((newConfig: ViewConfig) => {
    if (activeView) {
      handleViewUpdate(activeView.id, { config: newConfig })
    }
  }, [activeView, handleViewUpdate])

  // Create a new view
  const handleViewCreate = useCallback((name: string, layout: LayoutType) => {
    const newView: View = {
      id: `view-${Date.now()}`,
      name,
      layout,
      config: { ...DEFAULT_VIEW_CONFIG },
    }
    setViews(prev => [...prev, newView])
    // Switch to the new view
    setSearchParams({ view: newView.id }, { replace: true })
  }, [setSearchParams])

  // Delete a view
  const handleViewDelete = useCallback((viewId: string) => {
    const viewToDelete = views.find(v => v.id === viewId)
    if (viewToDelete?.isDefault) return // Can't delete default views

    setViews(prev => prev.filter(v => v.id !== viewId))

    // If we deleted the active view, switch to first view
    if (activeViewId === viewId) {
      const firstView = views.find(v => v.id !== viewId)
      if (firstView) {
        setSearchParams({ view: firstView.id }, { replace: true })
      }
    }
  }, [views, activeViewId, setSearchParams])

  // Fade-in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Resize handler for agent panel
  useEffect(() => {
    if (!isResizing) return

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = agentPosition === 'right'
        ? window.innerWidth - e.clientX
        : e.clientX
      setAgentWidth(Math.min(AGENT_PANEL.MAX_WIDTH, Math.max(AGENT_PANEL.MIN_WIDTH, newWidth)))
    }

    const handleMouseUp = () => setIsResizing(false)

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing, agentPosition])

  // Handlers
  const handleCardClick = useCallback(
    (cardId: string) => navigate(`/${workspaceSlug}/plans/${planId}/cards/${cardId}?view=${activeViewId}`),
    [navigate, workspaceSlug, planId, activeViewId]
  )

  const handleLogoClick = useCallback(() => {
    if (workspaceSlug) {
      navigate(`/${workspaceSlug}/new`)
    } else {
      navigate('/')
    }
  }, [navigate, workspaceSlug])

  // Filter and sort cards using active view's config (must be before early returns)
  const filteredCards = useMemo(
    () => {
      if (!plan) return []
      return activeView ? filterCards(plan.cards, activeView.config) : plan.cards
    },
    [plan, activeView]
  )

  const sortedCards = useMemo(
    () => {
      if (!plan) return []
      return activeView ? sortCards(filteredCards, activeView.config.sort, plan.phases) : filteredCards
    },
    [plan, filteredCards, activeView]
  )

  // Computed values (must be before early returns)
  const tasksComplete = useMemo(
    () => plan?.cards.filter((c) => c.status === 'done').length ?? 0,
    [plan]
  )
  const totalTasks = plan?.cards.length ?? 0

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
            onClick={() => workspaceSlug ? navigate(`/${workspaceSlug}/new`) : navigate('/')}
            className="text-primary hover:underline"
          >
            Go back home
          </button>
        </div>
      </div>
    )
  }

  // Layout component based on active view's layout
  const LayoutComponent = activeView ? LAYOUT_COMPONENTS[activeView.layout] : LAYOUT_COMPONENTS.board
  const layoutProps = {
    phases: plan.phases,
    cards: sortedCards,
    onCardClick: handleCardClick,
    compactMode: activeView?.config.settings.compactMode ?? false,
    highlightedCardId,
  }

  return (
    <div
      className={cn(
        'h-screen flex flex-col bg-background transition-opacity duration-300',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
    >
      {/* Header */}
      <PlanHeader
        planName={plan.name}
        tasksComplete={tasksComplete}
        totalTasks={totalTasks}
        showInsights={showInsights}
        showAgent={showAgent}
        onLogoClick={handleLogoClick}
        onInsightsToggle={() => setShowInsights(!showInsights)}
        onAgentToggle={() => setShowAgent(!showAgent)}
        onShare={() => setShowShareDialog(true)}
      />

      {/* Share Dialog */}
      {planId && (
        <ShareDialog
          open={showShareDialog}
          onOpenChange={setShowShareDialog}
          planId={planId}
          planName={plan.name}
          workspaceSlug={workspaceSlug}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex">
        {/* Agent Panel (Left) */}
        {showAgent && agentPosition === 'left' && (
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
              planName={plan.name}
              planId={plan.id}
              onHighlightCard={setHighlightedCardId}
              onCardClick={handleCardClick}
              position="left"
            />
          </aside>
        )}

        {/* Main View Area */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* View Tabs */}
          <ViewTabs
            views={views}
            activeViewId={activeViewId}
            onViewSelect={handleViewSelect}
            onViewUpdate={handleViewUpdate}
            onViewCreate={handleViewCreate}
            onViewDelete={handleViewDelete}
          />

          {/* View Toolbar - Search, Filter, Sort */}
          {activeView && (
            <ViewToolbar
              phases={plan.phases}
              config={activeView.config}
              onConfigChange={handleConfigChange}
              resultCount={sortedCards.length}
              totalCount={plan.cards.length}
            />
          )}

          {/* Layout Content */}
          <div className="flex-1 overflow-hidden">
            <LayoutComponent {...layoutProps} />
          </div>
        </div>

        {/* Insights Panel */}
        {showInsights && (
          <aside
            style={{ width: INSIGHTS_PANEL.WIDTH }}
            className="border-l border-border flex-shrink-0 bg-background animate-slide-in-right"
          >
            <InsightsPanel
              phases={plan.phases}
              cards={plan.cards}
              budgetItems={plan.budgetItems}
              risks={plan.risks}
              totalBudget={plan.totalBudget}
            />
          </aside>
        )}

        {/* Agent Panel (Right) */}
        {showAgent && agentPosition === 'right' && (
          <aside style={{ width: agentWidth }} className="flex-shrink-0 relative">
            {/* Resize Handle */}
            <div
              onMouseDown={() => setIsResizing(true)}
              className={cn(
                'absolute left-0 top-0 bottom-0 w-1 cursor-col-resize z-10',
                'hover:bg-primary/40 transition-colors',
                isResizing && 'bg-primary/40'
              )}
            />
            <AgentSidecar
              onClose={() => setShowAgent(false)}
              planName={plan.name}
              planId={plan.id}
              onHighlightCard={setHighlightedCardId}
              onCardClick={handleCardClick}
              position="right"
            />
          </aside>
        )}
      </div>
    </div>
  )
}
