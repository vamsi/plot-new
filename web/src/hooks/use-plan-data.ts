// =============================================================================
// usePlanData
// Fetches plan + cards, handles redirect on generating status, builds plan memo
// =============================================================================

import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePlanStore } from '@/stores/plan-store'
import type { Card } from '@/types'

interface UsePlanDataOptions {
  planId: string | undefined
  workspaceSlug: string
}

export function usePlanData({ planId, workspaceSlug }: UsePlanDataOptions) {
  const navigate = useNavigate()

  const currentPlan = usePlanStore((state) => state.currentPlan)
  const cards = usePlanStore((state) => state.cards)
  const isLoading = usePlanStore((state) => state.isLoading)
  const error = usePlanStore((state) => state.error)
  const fetchPlan = usePlanStore((state) => state.fetchPlan)
  const clearCurrentPlan = usePlanStore((state) => state.clearCurrentPlan)
  const toggleFavorite = usePlanStore((state) => state.toggleFavorite)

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

  // Build plan object with frontend shape
  const plan = useMemo(() => {
    if (!currentPlan) return null
    return {
      ...currentPlan,
      phases: (currentPlan.phases || []).map((p: { id: string; slug: string; name: string; color?: string; order?: number }) => ({
        id: p.id,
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

  // Computed stats
  const tasksComplete = useMemo(
    () => plan?.cards.filter((c: Card) => c.is_done).length ?? 0,
    [plan]
  )
  const totalTasks = plan?.cards.length ?? 0

  return {
    plan,
    currentPlan,
    cards,
    isLoading,
    error,
    tasksComplete,
    totalTasks,
    toggleFavorite,
  }
}
