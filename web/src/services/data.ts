// =============================================================================
// DATA SERVICE
// Centralized data fetching - will be replaced by API calls
// =============================================================================

import {
  DEMO_PLAN,
  DEMO_PHASES,
  DEMO_CARDS,
  DEMO_BUDGET_ITEMS,
  DEMO_RISKS,
  DEMO_TOTAL_BUDGET,
  DEMO_CARD,
  DEMO_THREADS,
  DEMO_MESSAGES,
  DEMO_ARTIFACTS,
} from '@/data'
import type { Card } from '@/types'
import type { Phase, BudgetItem, Risk, CardDetail, Thread, Message, Artifact } from '@/data'

// =============================================================================
// TYPES
// =============================================================================

export interface Plan {
  id: string
  name: string
  totalBudget: number
  phases: Phase[]
  cards: Card[]
  budgetItems: BudgetItem[]
  risks: Risk[]
}

export interface CardWithContext {
  card: CardDetail
  plan: Plan
  threads: Thread[]
  messages: Record<string, Message[]>
  artifacts: Artifact[]
}

// =============================================================================
// PLAN DATA
// =============================================================================

// In-memory store of plans (simulates database)
const PLANS: Record<string, Plan> = {
  [DEMO_PLAN.id]: {
    id: DEMO_PLAN.id,
    name: DEMO_PLAN.name,
    totalBudget: DEMO_TOTAL_BUDGET,
    phases: DEMO_PHASES,
    cards: DEMO_CARDS,
    budgetItems: DEMO_BUDGET_ITEMS,
    risks: DEMO_RISKS,
  },
}

// Card details store (simulates database)
const CARD_DETAILS: Record<string, CardDetail> = {
  [DEMO_CARD.id]: DEMO_CARD,
}

// =============================================================================
// API FUNCTIONS
// These will be replaced with actual API calls
// =============================================================================

/**
 * Get a plan by ID
 */
export function getPlanById(planId: string): Plan | null {
  return PLANS[planId] || null
}

/**
 * Get all cards for a plan
 */
export function getCardsByPlanId(planId: string): Card[] {
  const plan = PLANS[planId]
  return plan?.cards || []
}

/**
 * Get a card with all its context (for detail page)
 */
export function getCardWithContext(cardId: string, planId: string): CardWithContext | null {
  const plan = getPlanById(planId)
  if (!plan) return null

  // Find card in plan
  const basicCard = plan.cards.find((c) => c.id === cardId)
  if (!basicCard) return null

  // Get detailed card data (or generate from basic card)
  const cardDetail = CARD_DETAILS[cardId] || generateCardDetail(basicCard, plan)

  return {
    card: cardDetail,
    plan,
    threads: DEMO_THREADS, // In real app, fetch by cardId
    messages: DEMO_MESSAGES, // In real app, fetch by threadIds
    artifacts: DEMO_ARTIFACTS, // In real app, fetch by cardId
  }
}

/**
 * Generate CardDetail from basic Card data
 * Used when detailed data isn't available
 */
function generateCardDetail(card: Card, plan: Plan): CardDetail {
  const phase = plan.phases.find((p) => p.id === card.phase)

  return {
    id: card.id,
    title: card.title,
    phase: phase?.name || card.phase || 'Unknown',
    phaseColor: phase?.color || '#6B7280',
    status: card.status,
    priority: card.priority,
    budget: card.budget || 0,
    dueDate: card.due_date || '',
    estimatedTime: '',
    description: card.description || '',
    labels: [],
    checklist: [],
    dependsOn: card.dependency_ids.map((depId) => {
      const depCard = plan.cards.find((c) => c.id === depId)
      return {
        id: depId,
        title: depCard?.title || 'Unknown task',
        done: depCard?.status === 'done',
      }
    }),
    blocking: plan.cards
      .filter((c) => c.dependency_ids.includes(card.id))
      .map((c) => ({
        id: c.id,
        title: c.title,
        done: c.status === 'done',
      })),
  }
}

/**
 * Get the default plan ID (for redirects)
 */
export function getDefaultPlanId(): string {
  return DEMO_PLAN.id
}
