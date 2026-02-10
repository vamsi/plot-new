// =============================================================================
// SHARED PLAN PAGE
// Public read-only view of a shared plan
// =============================================================================

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Logo } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import { Badge } from '@/components/ui/badge'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import type { SharedPlanWithCards, SharedCard, SharedAttachment } from '@/types'

// =============================================================================
// SHARED CARD DETAIL PANEL
// =============================================================================

interface CardDetailPanelProps {
  card: SharedCard
  attachments: SharedAttachment[]
  onClose: () => void
}

function CardDetailPanel({ card, attachments, onClose }: CardDetailPanelProps) {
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
            {card.phase_id && <Badge variant="outline">{card.phase_id}</Badge>}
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
  // Group cards by phase
  const cardsByPhase = useMemo(() => {
    const grouped: Record<string, SharedCard[]> = {}
    phases.forEach(phase => {
      grouped[phase.id] = cards.filter(c => c.phase_id === phase.id)
    })
    // Add uncategorized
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
            {/* Column Header */}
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

            {/* Cards */}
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
// READ-ONLY CARD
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
        'text-sm font-medium text-foreground leading-snug mb-2',
        isDone && 'line-through text-muted-foreground'
      )}>
        {card.title}
      </h4>

      <div className="flex items-center gap-2 flex-wrap">
        <Badge
          variant={card.status === 'done' ? 'success' : card.status === 'blocked' ? 'destructive' : 'muted'}
          className="text-xs"
        >
          {card.status.replace('_', ' ')}
        </Badge>
        {card.priority !== 'medium' && (
          <Badge
            variant={card.priority === 'critical' || card.priority === 'high' ? 'destructive' : 'secondary'}
            className="text-xs"
          >
            {card.priority}
          </Badge>
        )}
        {card.budget && (
          <span className="text-xs text-muted-foreground">${card.budget.toLocaleString()}</span>
        )}
      </div>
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

  // Fetch shared plan
  useEffect(() => {
    if (!shareToken) return

    const fetchData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const planData = await api.getSharedPlan(shareToken)
        setData(planData)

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

  // Convert plan phases to board format
  const phases: Phase[] = useMemo(() => {
    if (!data?.plan.phases) return []
    return data.plan.phases.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color || '#3B82F6',
    }))
  }, [data?.plan.phases])

  // Sort cards
  const sortedCards = useMemo(() => {
    if (!data?.cards) return []
    return [...data.cards].sort((a, b) => a.order - b.order)
  }, [data?.cards])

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
          <span className="text-sm font-semibold text-foreground">Plane</span>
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

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        <ReadOnlyBoardView
          phases={phases}
          cards={sortedCards}
          onCardClick={handleCardClick}
        />
      </div>

      {/* Card Detail Panel */}
      {selectedCard && (
        <CardDetailPanel
          card={selectedCard}
          attachments={attachments}
          onClose={() => setSelectedCard(null)}
        />
      )}

      {/* Footer */}
      <footer className="border-t border-border px-5 py-3 text-center">
        <p className="text-xs text-muted-foreground">
          Shared via{' '}
          <Link to="/" className="text-primary hover:underline">
            Plane
          </Link>
        </p>
      </footer>
    </div>
  )
}
