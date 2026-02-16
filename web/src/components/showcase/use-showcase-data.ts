// =============================================================================
// SHOWCASE DATA HOOK
// Transforms raw API data into display-ready shapes for showcase components
// =============================================================================

import { useMemo, useRef, useState, useEffect } from 'react'
import type {
  SharedPlanWithCards,
  SharedAttachment,
  SharedPhaseStats,
  SharedCard,
  PhaseConfig,
  Risk,
} from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface ShowcasePhase {
  id: string
  name: string
  color: string
  description?: string
  weeksLabel?: string
  order: number
  cardCount: number
  completedCount: number
  progressPct: number
  budget?: number
  cards: SharedCard[]
}

export interface ShowcaseData {
  // Hero
  planName: string
  description: string
  intent?: string
  score?: number
  createdByName?: string
  goal?: string

  // Metrics
  durationLabel: string
  totalTasks: number
  completedTasks: number
  completionPct: number
  totalBudgetFormatted: string
  totalHours: number
  riskCount: number
  currency: string

  // Phases
  phases: ShowcasePhase[]

  // Risks
  risks: Risk[]

  // Tags
  tags: string[]

  // Deliverables
  topDeliverables: SharedAttachment[]
  totalDeliverables: number
}

// =============================================================================
// DURATION FORMATTING
// =============================================================================

function formatDuration(days: number | undefined): string {
  if (!days) return 'Ongoing'
  if (days <= 14) return `${days} days`
  if (days <= 60) return `${Math.round(days / 7)} weeks`
  return `${Math.round(days / 30)} months`
}

function formatBudget(amount: number | undefined, currency: string): string {
  if (!amount) return ''
  const symbol = currency === 'USD' ? '$' : currency
  if (amount >= 1000000) return `${symbol}${(amount / 1000000).toFixed(1)}M`
  if (amount >= 1000) return `${symbol}${(amount / 1000).toFixed(0)}K`
  return `${symbol}${amount.toLocaleString()}`
}

// =============================================================================
// MAIN HOOK
// =============================================================================

export function useShowcaseData(
  data: SharedPlanWithCards,
  attachments: SharedAttachment[],
): ShowcaseData {
  return useMemo(() => {
    const { plan, cards, phase_stats } = data

    // Build phase stats lookup
    const statsMap = new Map<string, SharedPhaseStats>()
    for (const s of phase_stats || []) {
      statsMap.set(s.phase_id, s)
    }

    // Group cards by phase
    const cardsByPhase = new Map<string, SharedCard[]>()
    for (const card of cards) {
      const pid = card.phase_id || '_none'
      if (!cardsByPhase.has(pid)) cardsByPhase.set(pid, [])
      cardsByPhase.get(pid)!.push(card)
    }

    // Build showcase phases
    const phases: ShowcasePhase[] = (plan.phases || [])
      .sort((a, b) => a.order - b.order)
      .map((p: PhaseConfig) => {
        const stats = statsMap.get(p.id)
        const phaseCards = cardsByPhase.get(p.id) || []
        const total = stats?.total_cards || phaseCards.length
        const completed = stats?.completed_cards || phaseCards.filter(c => c.status === 'done').length
        return {
          id: p.id,
          name: p.name,
          color: p.color || '#3B82F6',
          description: p.description,
          weeksLabel: p.weeks_label,
          order: p.order,
          cardCount: total,
          completedCount: completed,
          progressPct: total > 0 ? Math.round((completed / total) * 100) : 0,
          budget: stats?.total_budget,
          cards: phaseCards.sort((a, b) => a.order - b.order),
        }
      })

    // Total hours from AI insights
    const totalHours = plan.ai_insights?.total_hours || 0

    // Select top 6 diverse attachments
    const typesSeen = new Set<string>()
    const topDeliverables: SharedAttachment[] = []
    // First pass: pick one of each type
    for (const a of attachments) {
      if (topDeliverables.length >= 6) break
      if (!typesSeen.has(a.attachment_type)) {
        typesSeen.add(a.attachment_type)
        topDeliverables.push(a)
      }
    }
    // Second pass: fill remaining slots
    for (const a of attachments) {
      if (topDeliverables.length >= 6) break
      if (!topDeliverables.find(d => d.id === a.id)) {
        topDeliverables.push(a)
      }
    }

    const completedTasks = cards.filter(c => c.status === 'done').length

    return {
      planName: plan.name,
      description: plan.description || '',
      intent: plan.intent,
      score: plan.plan_score,
      createdByName: plan.created_by_name,
      goal: plan.goal,

      durationLabel: formatDuration(plan.duration_days),
      totalTasks: cards.length,
      completedTasks,
      completionPct: cards.length > 0 ? Math.round((completedTasks / cards.length) * 100) : 0,
      totalBudgetFormatted: formatBudget(plan.total_budget, plan.currency),
      totalHours,
      riskCount: (plan.risks || []).length,
      currency: plan.currency,

      phases,
      risks: plan.risks || [],
      tags: plan.tags || [],
      topDeliverables,
      totalDeliverables: attachments.length,
    }
  }, [data, attachments])
}

// =============================================================================
// SCROLL REVEAL HOOK
// =============================================================================

export function useScrollReveal() {
  const ref = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.1 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return { ref, isVisible }
}
