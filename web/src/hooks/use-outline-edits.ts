// =============================================================================
// USE OUTLINE EDITS HOOK
// Debounced plan field saves + immediate phase saves for outline blocks
// =============================================================================

import { useRef, useEffect, useCallback } from 'react'
import { api } from '@/lib/api'
import { usePlanStore } from '@/stores/plan-store'
import type { Risk } from '@/types'

// =============================================================================
// HOOK
// =============================================================================

export function useOutlineEdits({ planId }: { planId: string }) {
  const pendingRef = useRef<Record<string, unknown>>({})
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fire the batched PATCH
  const fireSave = useCallback(() => {
    const pending = pendingRef.current
    if (Object.keys(pending).length === 0) return

    const data = { ...pending }
    pendingRef.current = {}

    api.updatePlan(planId, data as Record<string, unknown>)
      .then((plan) => {
        usePlanStore.getState().setCurrentPlan(plan)
      })
      .catch(() => {})
  }, [planId])

  // Flush with keepalive (for beforeunload)
  const flush = useCallback(() => {
    const pending = pendingRef.current
    if (Object.keys(pending).length === 0) return

    const data = { ...pending }
    pendingRef.current = {}

    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }

    api.flushPlanUpdate(planId, data)
  }, [planId])

  // Save a plan-level field (debounced 1s)
  const savePlanField = useCallback((field: string, value: unknown) => {
    pendingRef.current = { ...pendingRef.current, [field]: value }

    // Optimistic update in store
    const current = usePlanStore.getState().currentPlan
    if (current) {
      usePlanStore.getState().setCurrentPlan({ ...current, [field]: value })
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }
    timerRef.current = setTimeout(fireSave, 1000)
  }, [fireSave])

  // Save risks (delegates to savePlanField)
  const saveRisks = useCallback((risks: Risk[]) => {
    savePlanField('risks', risks)
  }, [savePlanField])

  // Save phase fields (immediate, no debounce)
  const savePhase = useCallback((phaseId: string, updates: Record<string, unknown>) => {
    usePlanStore.getState().updatePhase(phaseId, updates as { name?: string; color?: string; description?: string })
  }, [])

  // Flush on unmount and beforeunload
  useEffect(() => {
    const handleBeforeUnload = () => flush()
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      flush()
    }
  }, [flush])

  return { savePlanField, savePhase, saveRisks, flush }
}
