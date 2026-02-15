// =============================================================================
// SHARED PLAN PAGE
// Public read-only view of a shared plan
// =============================================================================

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Logo, BoardIcon, ListIcon, CalendarIcon, TimelineIcon, GridIcon } from '@/components/icons'
import { FileText } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import {
  ReadOnlyListView,
  ReadOnlyCalendarView,
  ReadOnlyTimelineView,
  ReadOnlyGridView,
} from './read-only-views'
import type { SharedPlanWithCards, SharedCard, SharedAttachment, SharedView, LayoutType } from '@/types'

// =============================================================================
// LAYOUT ICON MAP
// =============================================================================

const LAYOUT_ICONS: Record<LayoutType, typeof BoardIcon> = {
  board: BoardIcon,
  list: ListIcon,
  calendar: CalendarIcon,
  timeline: TimelineIcon,
  grid: GridIcon,
}

// =============================================================================
// CARD FILTERING & SORTING FOR SHARED VIEWS
// =============================================================================

function filterSharedCards(cards: SharedCard[], view: SharedView): SharedCard[] {
  const config = view.config
  if (!config) return cards

  return cards.filter(card => {
    // Status filter
    if (config.filters?.status?.length && !config.filters.status.includes(card.status)) {
      return false
    }
    // Priority filter
    if (config.filters?.priority?.length && !config.filters.priority.includes(card.priority)) {
      return false
    }
    // Phase filter
    if (config.filters?.phase?.length && card.phase_id && !config.filters.phase.includes(card.phase_id)) {
      return false
    }
    // Show completed setting
    if (config.settings?.showCompleted === false && card.status === 'done') {
      return false
    }
    return true
  })
}

function sortSharedCards(cards: SharedCard[], view: SharedView, phases: Phase[]): SharedCard[] {
  const sort = view.config?.sort
  if (!sort) return cards

  const sorted = [...cards]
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
// SHARED CARD DETAIL PANEL
// =============================================================================

interface CardDetailPanelProps {
  card: SharedCard
  attachments: SharedAttachment[]
  phaseName?: string
  onClose: () => void
}

function CardDetailPanel({ card, attachments, phaseName, onClose }: CardDetailPanelProps) {
  const cardAttachments = attachments.filter(a => a.card_id === card.id)

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-background/80 backdrop-blur-xs"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-xl bg-background border-l border-border shadow-xl animate-slide-in-right overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-border">
          <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="text-lg font-semibold text-foreground">{card.title}</h2>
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
            <Badge variant={card.status === 'done' ? 'success' : 'muted'}>
              {card.status.replace('_', ' ')}
            </Badge>
            <Badge variant={card.priority === 'critical' || card.priority === 'high' ? 'destructive' : 'secondary'}>
              {card.priority}
            </Badge>
            {phaseName && <Badge variant="outline">{phaseName}</Badge>}
          </div>
        </div>

        {/* Content */}
        <ScrollArea className="flex-1">
          <div className="p-6 space-y-6">
            {/* Description */}
            {card.description && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-2">Description</h3>
                <p className="text-sm text-foreground whitespace-pre-wrap">{card.description}</p>
              </div>
            )}

            {/* Details */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Details</h3>
              <div className="space-y-2 text-sm">
                {card.due_date && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Due:</span>
                    <span>{new Date(card.due_date).toLocaleDateString()}</span>
                  </div>
                )}
                {card.budget && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Budget:</span>
                    <span>${card.budget.toLocaleString()}</span>
                  </div>
                )}
                {card.tags.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-muted-foreground">Tags:</span>
                    {card.tags.map(tag => (
                      <Badge key={tag} variant="secondary">{tag}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Attachments */}
            {cardAttachments.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-3">Attachments</h3>
                <div className="space-y-3">
                  {cardAttachments.map(attachment => (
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

interface Phase {
  id: string
  name: string
  color: string
}

interface ReadOnlyBoardViewProps {
  phases: Phase[]
  cards: SharedCard[]
  onCardClick: (card: SharedCard) => void
}

function ReadOnlyBoardView({ phases, cards, onCardClick }: ReadOnlyBoardViewProps) {
  const cardsByPhase = useMemo(() => {
    const grouped: Record<string, SharedCard[]> = {}
    phases.forEach(phase => {
      grouped[phase.id] = cards.filter(c => c.phase_id === phase.id)
    })
    const uncategorized = cards.filter(c => !c.phase_id || !phases.find(p => p.id === c.phase_id))
    if (uncategorized.length > 0) {
      grouped['_uncategorized'] = uncategorized
    }
    return grouped
  }, [phases, cards])

  const allPhases = useMemo(() => {
    const result = [...phases]
    if (cardsByPhase['_uncategorized']?.length) {
      result.push({ id: '_uncategorized', name: 'Uncategorized', color: '#6B7280' })
    }
    return result
  }, [phases, cardsByPhase])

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
                {cardsByPhase[phase.id]?.length || 0}
              </span>
            </div>
            <div className="space-y-2">
              {(cardsByPhase[phase.id] || []).map(card => (
                <ReadOnlyCard
                  key={card.id}
                  card={card}
                  onClick={() => onCardClick(card)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}

// =============================================================================
// READ-ONLY CARD — title only, properties visible in detail panel
// =============================================================================

interface ReadOnlyCardProps {
  card: SharedCard
  onClick: () => void
}

function ReadOnlyCard({ card, onClick }: ReadOnlyCardProps) {
  const isDone = card.status === 'done'

  return (
    <div
      onClick={onClick}
      className={cn(
        'p-3 bg-card border border-border rounded-lg cursor-pointer transition-all',
        'hover:border-border-hover hover:shadow-xs',
        isDone && 'opacity-60'
      )}
    >
      <h4 className={cn(
        'text-sm font-medium text-foreground leading-snug',
        isDone && 'line-through text-muted-foreground'
      )}>
        {card.title}
      </h4>
    </div>
  )
}

// =============================================================================
// MAIN PAGE
// =============================================================================

export function SharedPlanPage() {
  const { shareToken } = useParams<{ shareToken: string }>()
  const [data, setData] = useState<SharedPlanWithCards | null>(null)
  const [attachments, setAttachments] = useState<SharedAttachment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedCard, setSelectedCard] = useState<SharedCard | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [activeViewId, setActiveViewId] = useState<string | null>(null)
  const [isOverviewActive, setIsOverviewActive] = useState(false)

  // Fetch shared plan
  useEffect(() => {
    if (!shareToken) return

    const fetchData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const planData = await api.getSharedPlan(shareToken)
        setData(planData)

        // Default: show overview if enabled, otherwise first view
        if (planData.plan.overview_enabled && planData.plan.overview_content) {
          setIsOverviewActive(true)
        } else if (planData.views?.length > 0) {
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

  // All cards sorted by order as base
  const allCards = useMemo(() => {
    if (!data?.cards) return []
    return [...data.cards].sort((a, b) => a.order - b.order)
  }, [data?.cards])

  // Apply active view's filters & sort
  const viewCards = useMemo(() => {
    if (!activeView) return allCards
    const filtered = filterSharedCards(allCards, activeView)
    return sortSharedCards(filtered, activeView, phases)
  }, [allCards, activeView, phases])

  const handleCardClick = useCallback((card: SharedCard) => {
    setSelectedCard(card)
  }, [])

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

  const { plan, cards } = data
  const tasksComplete = cards.filter(c => c.status === 'done').length
  const totalTasks = cards.length
  const hasOverview = !!(plan.overview_enabled && plan.overview_content)

  // Render the active view
  const renderView = () => {
    const layout = activeView?.layout || 'board'
    const viewProps = { phases, cards: viewCards, onCardClick: handleCardClick }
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
        isVisible ? 'opacity-100' : 'opacity-0'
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
          <Badge variant="muted">
            {tasksComplete}/{totalTasks}
          </Badge>
          <Badge variant="secondary" className="text-xs">
            Shared
          </Badge>
        </div>

        <ThemeToggle />
      </header>

      {/* Plan Description */}
      {plan.description && (
        <div className="border-b border-border px-5 py-3 bg-muted/50">
          <p className="text-sm text-muted-foreground max-w-3xl">{plan.description}</p>
        </div>
      )}

      {/* View Tab Bar — shows actual view names */}
      {(sharedViews.length > 1 || hasOverview) && (
        <div className="border-b border-border px-5 py-1.5 flex items-center gap-1 overflow-x-auto">
          {hasOverview && (
            <button
              onClick={() => { setIsOverviewActive(true); setActiveViewId(null) }}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                isOverviewActive
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              )}
            >
              <FileText size={14} />
              Overview
            </button>
          )}
          {sharedViews.map(view => {
            const Icon = LAYOUT_ICONS[view.layout] || BoardIcon
            const isActive = activeView?.id === view.id && !isOverviewActive
            return (
              <button
                key={view.id}
                onClick={() => { setActiveViewId(view.id); setIsOverviewActive(false) }}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                )}
              >
                <Icon size={14} />
                {view.name}
              </button>
            )
          })}
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        {isOverviewActive && hasOverview ? (
          <div className="h-full overflow-y-auto">
            <div
              className="overview-editor max-w-4xl mx-auto px-10 py-8"
              dangerouslySetInnerHTML={{ __html: plan.overview_content! }}
            />
          </div>
        ) : (
          renderView()
        )}
      </div>

      {/* Card Detail Panel */}
      {selectedCard && (
        <CardDetailPanel
          card={selectedCard}
          attachments={attachments}
          phaseName={selectedCard.phase_id ? phaseMap[selectedCard.phase_id] : undefined}
          onClose={() => setSelectedCard(null)}
        />
      )}

      {/* Footer */}
      <footer className="border-t border-border px-5 py-3 text-center">
        <p className="text-xs text-muted-foreground">
          Shared via{' '}
          <Link to="/" className="text-primary hover:underline">
            Plot
          </Link>
        </p>
      </footer>
    </div>
  )
}
