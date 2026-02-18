// =============================================================================
// usePlanData
// Fetches plan + tasks, handles redirect on generating status, builds plan memo
// =============================================================================

import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePlanStore } from '@/stores/plan-store'
import type { Task } from '@/types'

interface UsePlanDataOptions {
  planId: string | undefined
}

export function usePlanData({ planId }: UsePlanDataOptions) {
  const navigate = useNavigate()

  const currentPlan = usePlanStore((state) => state.currentPlan)
  const tasks = usePlanStore((state) => state.tasks)
  const isLoading = usePlanStore((state) => state.isLoading)
  const error = usePlanStore((state) => state.error)
  const fetchPlan = usePlanStore((state) => state.fetchPlan)
  const clearCurrentPlan = usePlanStore((state) => state.clearCurrentPlan)
  const toggleFavorite = usePlanStore((state) => state.toggleFavorite)

  // Ref to track the current planId being fetched (prevents duplicate calls)
  const fetchedPlanIdRef = useRef<string | null>(null)

  // Fetch plan from API
  useEffect(() => {
    if (planId && fetchedPlanIdRef.current !== planId) {
      fetchedPlanIdRef.current = planId
      fetchPlan(planId)
    }
    return () => {
      clearCurrentPlan()
      fetchedPlanIdRef.current = null
    }
  }, [planId, fetchPlan, clearCurrentPlan])

  // Redirect to generating page if plan is still being generated
  useEffect(() => {
    if (currentPlan?.status === 'generating' && planId) {
      navigate(`/plans/${planId}/generating`, { replace: true })
    }
  }, [currentPlan?.status, planId, navigate])

  // Build plan object with frontend shape
  const plan = useMemo(() => {
    if (!currentPlan) return null

    // Derive phases from property_definitions (Phase system property) if available,
    // falling back to legacy phases array for backward compatibility
    const phasePropDef = (currentPlan.property_definitions || []).find(
      (pd: { system_key?: string }) => pd.system_key === 'phase'
    )
    const phaseSource = phasePropDef?.options?.length
      ? phasePropDef.options.map((opt: { id: string; label: string; value: string; color?: string; order: number }) => ({
          id: opt.id,
          name: opt.label,
          slug: opt.value,
          color: opt.color,
          order: opt.order,
        }))
      : (currentPlan.phases || [])

    return {
      ...currentPlan,
      phases: phaseSource.map((p: { id: string; slug?: string; name: string; color?: string; order?: number }) => {
        const phaseTasks = tasks.filter(c => c.phase_id === p.id)
        const done = phaseTasks.filter(c => c.is_done).length
        const progress = phaseTasks.length > 0 ? Math.round((done / phaseTasks.length) * 100) : 0
        return {
          id: p.id,
          name: p.name,
          color: p.color || '#3B82F6',
          weeks: '',
          progress,
        }
      }),
      tasks: tasks,
      budgetItems: [],
      risks: currentPlan.risks || [],
      totalBudget: currentPlan.total_budget ?? 0,
    }
  }, [currentPlan, tasks])

  // Computed stats
  const tasksComplete = useMemo(
    () => plan?.tasks.filter((c: Task) => c.is_done).length ?? 0,
    [plan]
  )
  const totalTasks = plan?.tasks.length ?? 0

  return {
    plan,
    currentPlan,
    tasks,
    isLoading,
    error,
    tasksComplete,
    totalTasks,
    toggleFavorite,
  }
}
