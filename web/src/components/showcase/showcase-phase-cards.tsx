// =============================================================================
// SHOWCASE PHASE CARDS
// Expandable accordion sections showing cards per phase
// =============================================================================

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { ChevronDownIcon } from '@/components/icons'
import { useScrollReveal, type ShowcasePhase } from './use-showcase-data'
import type { SharedCard } from '@/types'

// =============================================================================
// PRIORITY DOT
// =============================================================================

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'bg-red-500',
  high: 'bg-orange-500',
  medium: 'bg-yellow-500',
  low: 'bg-blue-400',
}

// =============================================================================
// PHASE SECTION
// =============================================================================

interface PhaseSectionProps {
  phase: ShowcasePhase
  onCardClick: (card: SharedCard) => void
  defaultExpanded?: boolean
}

function PhaseSection({ phase, onCardClick, defaultExpanded = false }: PhaseSectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const [showAll, setShowAll] = useState(false)
  const visibleCards = showAll ? phase.cards : phase.cards.slice(0, 8)
  const hasMore = phase.cards.length > 8

  return (
    <div className="border border-border rounded-xl overflow-hidden bg-card">
      {/* Phase header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors text-left"
      >
        {/* Color indicator */}
        <div
          className="w-1 h-10 rounded-full flex-shrink-0"
          style={{ backgroundColor: phase.color }}
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-sm font-semibold text-foreground truncate">{phase.name}</h3>
            <Badge variant="muted" className="text-xs">
              {phase.completedCount}/{phase.cardCount}
            </Badge>
          </div>
          <Progress value={phase.progressPct} className="h-1" />
        </div>

        <ChevronDownIcon
          size={16}
          className={cn(
            'text-muted-foreground transition-transform duration-200 flex-shrink-0',
            isExpanded && 'rotate-180',
          )}
        />
      </button>

      {/* Expandable content */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1">
          {/* Phase description */}
          {phase.description && (
            <p className="text-sm text-muted-foreground mb-4 pl-4">{phase.description}</p>
          )}

          {/* Cards grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {visibleCards.map(card => {
              const isDone = card.status === 'done'
              return (
                <button
                  key={card.id}
                  onClick={() => onCardClick(card)}
                  className={cn(
                    'flex items-center gap-2.5 p-2.5 rounded-lg text-left transition-colors',
                    'hover:bg-muted/70',
                    isDone && 'opacity-60',
                  )}
                >
                  {/* Checkbox icon */}
                  <div
                    className={cn(
                      'w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center',
                      isDone
                        ? 'bg-green-500 border-green-500'
                        : 'border-border',
                    )}
                  >
                    {isDone && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    )}
                  </div>

                  {/* Title */}
                  <span
                    className={cn(
                      'text-sm text-foreground truncate flex-1',
                      isDone && 'line-through text-muted-foreground',
                    )}
                  >
                    {card.title}
                  </span>

                  {/* Priority dot */}
                  <div
                    className={cn(
                      'w-2 h-2 rounded-full flex-shrink-0',
                      PRIORITY_COLORS[card.priority] || 'bg-muted',
                    )}
                    title={card.priority}
                  />
                </button>
              )
            })}
          </div>

          {/* Show more */}
          {hasMore && !showAll && (
            <button
              onClick={() => setShowAll(true)}
              className="mt-3 pl-4 text-xs text-primary hover:underline"
            >
              Show all {phase.cards.length} tasks
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface ShowcasePhaseCardsProps {
  phases: ShowcasePhase[]
  onCardClick: (card: SharedCard) => void
}

export function ShowcasePhaseCards({ phases, onCardClick }: ShowcasePhaseCardsProps) {
  const { ref, isVisible } = useScrollReveal()

  if (phases.length === 0) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-5">
          Plan Breakdown
        </h2>

        <div className="space-y-3">
          {phases.map((phase, i) => (
            <PhaseSection
              key={phase.id}
              phase={phase}
              onCardClick={onCardClick}
              defaultExpanded={i === 0}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
