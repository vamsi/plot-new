// =============================================================================
// SHARED TYPES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Card } from '@/types'
import type { Phase } from '@/data'

/**
 * Common props shared by all layout components.
 * Every layout receives the same data and callbacks.
 */
export interface LayoutProps {
  /** Project phases for grouping/organizing cards */
  phases: Phase[]
  /** Cards to display (already filtered/sorted by parent) */
  cards: Card[]
  /** Callback when user clicks a card to view details */
  onCardClick: (cardId: string) => void
  /** Optional: Display cards in compact mode */
  compactMode?: boolean
  /** Optional: Card ID to highlight with glow effect */
  highlightedCardId?: string | null
}

/**
 * Callback signature for updating card properties inline.
 * Used by interactive property editors.
 */
export type CardUpdateHandler = (cardId: string, updates: Partial<Card>) => void

/**
 * Props for individual card/row components that support inline editing.
 */
export interface EditableCardProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isDragging?: boolean
}
