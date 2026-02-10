// =============================================================================
// PLAN PAGE
// Main workspace for viewing and managing plan tasks
// =============================================================================

import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { usePlanData } from '@/hooks/use-plan-data'
import { useViewManager } from '@/hooks/use-view-manager'
import { AgentSidecar } from '@/components/agent-sidecar'
import type { AgentContext } from '@/components/agent-sidecar'
import { BoardView, ListView, CalendarView, TimelineView, GridView } from '@/components/plan-views'
import { InlineCardDetail } from '@/components/card-detail'
import {
  PlanHeader,
  ShareDialog,
  ViewTabs,
  InsightsPanel,
  ViewToolbar,
} from '@/components/plan'
import { cn } from '@/lib/utils'
import { AGENT_PANEL, INSIGHTS_PANEL } from '@/constants'
import { usePlanStore } from '@/stores/plan-store'
import { api } from '@/lib/api'
import type { Card, Attachment } from '@/types'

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
  } = usePlanData({ planId, workspaceSlug })

  // View management hook
  const {
    views,
    activeViewId,
    activeView,
    sortedCards,
    handleViewSelect,
    handleViewUpdate,
    handleConfigChange,
    handleViewCreate,
    handleViewDelete,
  } = useViewManager({
    planId,
    cards: plan?.cards ?? [],
    phases: plan?.phases ?? [],
  })

  // UI State
  const [isVisible, setIsVisible] = useState(false)
  const [showInsights, setShowInsights] = useState(false)
  const [showAgent, setShowAgent] = useState(true)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [agentWidth, setAgentWidth] = useState<number>(AGENT_PANEL.DEFAULT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null)

  // Agent context state
  const [agentContext, setAgentContext] = useState<AgentContext>({
    planId: planId || '',
    planName: '',
    cardId: null,
    cardTitle: null,
  })

  // Card-level state for inline detail
  const [cardAttachments, setCardAttachments] = useState<Attachment[]>([])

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

  // Read ?card= query param on mount to open card inline
  useEffect(() => {
    const cardParam = searchParams.get('card')
    if (cardParam && plan?.cards) {
      const card = plan.cards.find(c => c.id === cardParam)
      if (card) {
        setAgentContext(prev => ({ ...prev, cardId: card.id, cardTitle: card.title }))
      }
    }
  }, [plan?.cards]) // eslint-disable-line react-hooks/exhaustive-deps

  // Load attachments when card context changes
  useEffect(() => {
    if (agentContext.cardId && workspaceSlug) {
      api.getAttachments(workspaceSlug, agentContext.cardId)
        .then(setCardAttachments)
        .catch(() => setCardAttachments([]))
    } else {
      setCardAttachments([])
    }
  }, [agentContext.cardId, workspaceSlug])

  // Fade-in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Resize handler for agent panel (always left side)
  useEffect(() => {
    if (!isResizing) return

    const doc = containerRef.current?.ownerDocument ?? document
    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX
      setAgentWidth(Math.min(AGENT_PANEL.MAX_WIDTH, Math.max(AGENT_PANEL.MIN_WIDTH, newWidth)))
    }

    const handleMouseUp = () => setIsResizing(false)

    doc.addEventListener('mousemove', handleMouseMove)
    doc.addEventListener('mouseup', handleMouseUp)
    return () => {
      doc.removeEventListener('mousemove', handleMouseMove)
      doc.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  // Handlers
  const handleCardClick = useCallback(
    (cardId: string) => {
      // Find the card to get its title
      const card = plan?.cards.find(c => c.id === cardId)
      if (card) {
        setAgentContext(prev => ({ ...prev, cardId: card.id, cardTitle: card.title }))
        // Update query param
        setSearchParams(prev => {
          prev.set('card', cardId)
          return prev
        })
      }
    },
    [plan?.cards, setSearchParams]
  )

  const handleInlineCardBack = useCallback(() => {
    setAgentContext(prev => ({ ...prev, cardId: null, cardTitle: null }))
    setSearchParams(prev => {
      prev.delete('card')
      return prev
    })
  }, [setSearchParams])

  const handleContextChange = useCallback((context: AgentContext) => {
    setAgentContext(context)
    if (!context.cardId) {
      setSearchParams(prev => {
        prev.delete('card')
        return prev
      })
    }
  }, [setSearchParams])

  const handleLogoClick = useCallback(() => {
    if (workspaceSlug) {
      navigate(`/${workspaceSlug}/new`)
    } else {
      navigate('/')
    }
  }, [navigate, workspaceSlug])

  // Handle quick card creation (inline input)
  const handleCardCreate = useCallback(async (phaseId: string, title: string) => {
    if (!planId) return
    await usePlanStore.getState().createCard(workspaceSlug, planId, { title, phase_id: phaseId })
  }, [workspaceSlug, planId])

  // Handle full card creation (modal with all fields)
  const handleCardCreateFull = useCallback(async (data: { title: string; description?: string; phase_id?: string; priority?: Card['priority']; status?: Card['status']; due_date?: string; budget?: number }) => {
    if (!planId) return
    await usePlanStore.getState().createCard(workspaceSlug, planId, data)
  }, [workspaceSlug, planId])

  // Handle card deletion (confirmation is handled at the component level)
  const handleCardDelete = useCallback(async (cardId: string) => {
    await usePlanStore.getState().deleteCard(workspaceSlug, cardId)
  }, [workspaceSlug])

  // Handle card update - persist to API
  const handleCardUpdate = useCallback(async (cardId: string, updates: Partial<Card>) => {
    // Optimistic local update
    usePlanStore.getState().updateCard(cardId, updates)

    try {
      await api.updateCard(workspaceSlug, cardId, updates)

      // If is_done changed, refresh plan to get updated completed_cards counter
      if ('is_done' in updates && planId) {
        const refreshedPlan = await api.getPlan(workspaceSlug, planId)
        usePlanStore.getState().setCurrentPlan(refreshedPlan)
      }
    } catch {
      // Revert on failure by re-fetching
      if (planId) {
        const cards = await api.getCards(workspaceSlug, planId)
        usePlanStore.getState().setCards(cards)
      }
    }
  }, [workspaceSlug, planId])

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

  const isInlineCardOpen = !!agentContext.cardId

  // Layout component based on active view's layout
  const LayoutComponent = activeView ? LAYOUT_COMPONENTS[activeView.layout] : LAYOUT_COMPONENTS.board
  const layoutProps = {
    phases: plan.phases,
    cards: sortedCards,
    onCardClick: handleCardClick,
    compactMode: activeView?.config.settings.compactMode ?? false,
    highlightedCardId,
    onCardUpdate: handleCardUpdate,
    onCardCreate: handleCardCreate,
    onCardCreateFull: handleCardCreateFull,
    onCardDelete: handleCardDelete,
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
        tasksComplete={tasksComplete}
        totalTasks={totalTasks}
        showInsights={showInsights}
        showAgent={showAgent}
        isFavorite={currentPlan?.is_favorite ?? false}
        onLogoClick={handleLogoClick}
        onInsightsToggle={() => setShowInsights(!showInsights)}
        onAgentToggle={() => setShowAgent(!showAgent)}
        onFavoriteToggle={() => planId && toggleFavorite(workspaceSlug, planId)}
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
        {/* Agent Panel (Left - fixed) */}
        {showAgent && (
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
              onHighlightCard={setHighlightedCardId}
              onCardClick={handleCardClick}
              attachments={cardAttachments}
              onCardUpdated={() => {
                if (agentContext.cardId) {
                  api.getCard(workspaceSlug, agentContext.cardId).catch(() => {})
                }
              }}
              onAttachmentCreated={() => {
                if (agentContext.cardId) {
                  api.getAttachments(workspaceSlug, agentContext.cardId)
                    .then(setCardAttachments)
                    .catch(() => {})
                }
              }}
              onAttachmentClick={() => {
                // Could open attachment in the inline card detail's attachments tray
              }}
            />
          </aside>
        )}

        {/* Main View Area */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {isInlineCardOpen ? (
            /* Inline Card Detail */
            <InlineCardDetail
              cardId={agentContext.cardId!}
              workspaceSlug={workspaceSlug}
              onBack={handleInlineCardBack}
              onCardUpdated={() => {
                // Refresh plan cards
                if (planId) {
                  api.getCards(workspaceSlug, planId)
                    .then(cards => usePlanStore.getState().setCards(cards))
                    .catch(() => {})
                }
              }}
              onAttachmentCreated={() => {
                if (agentContext.cardId) {
                  api.getAttachments(workspaceSlug, agentContext.cardId)
                    .then(setCardAttachments)
                    .catch(() => {})
                }
              }}
            />
          ) : (
            /* Normal plan views */
            <>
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
            </>
          )}
        </div>

        {/* Insights Panel (hidden when inline card is open) */}
        {showInsights && !isInlineCardOpen && (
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
      </div>
    </div>
  )
}
