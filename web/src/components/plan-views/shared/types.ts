// =============================================================================
// SHARED TYPES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Card, Phase, PlanCollaborator } from '@/types'
import type { PropertiesVisibility } from '@/components/plan'
import type { CreateCardFormData } from '../create-card-dialog'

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
  /** Optional: Callback to persist card updates to the API */
  onCardUpdate?: (cardId: string, updates: Partial<Card>) => void
  /** Optional: Quick-add a card (title only) in a phase */
  onCardCreate?: (phase: string, title: string) => Promise<void>
  /** Optional: Create a card with full details via modal */
  onCardCreateFull?: (data: CreateCardFormData) => Promise<void>
  /** Optional: Callback to delete a card */
  onCardDelete?: (cardId: string) => Promise<void>
  /** Optional: Plan collaborators for assignee selection */
  collaborators?: PlanCollaborator[]
  /** Optional: Which card properties to show/hide */
  properties?: PropertiesVisibility
  /** Optional: Plan start date (ISO string) — used by timeline for anchor */
  planStartDate?: string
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
