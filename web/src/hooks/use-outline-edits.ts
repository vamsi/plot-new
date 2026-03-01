// =============================================================================
// USE OUTLINE EDITS HOOK
// Debounced plot field saves + immediate option saves for outline blocks
// =============================================================================

import { useRef, useEffect, useCallback } from 'react'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { Risk } from '@/types'

// =============================================================================
// HOOK
// =============================================================================

export function useOutlineEdits({ plotId }: { plotId: string }) {
  const pendingRef = useRef<Record<string, unknown>>({})
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fire the batched PATCH
  const fireSave = useCallback(() => {
    const pending = pendingRef.current
    if (Object.keys(pending).length === 0) return

    const data = { ...pending }
    pendingRef.current = {}

    api.updatePlot(plotId, data as Record<string, unknown>)
      .then((plot) => {
        useActivePlotStore.getState().setCurrentPlot(plot)
      })
      .catch(() => {})
  }, [plotId])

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

    api.flushPlotUpdate(plotId, data)
  }, [plotId])

  // Save a plot-level field (debounced 1s)
  const savePlotField = useCallback((field: string, value: unknown) => {
    pendingRef.current = { ...pendingRef.current, [field]: value }

    // Optimistic update in store
    const current = useActivePlotStore.getState().currentPlot
    if (current) {
      useActivePlotStore.getState().setCurrentPlot({ ...current, [field]: value })
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }
    timerRef.current = setTimeout(fireSave, 1000)
  }, [fireSave])

  // Save risks (delegates to savePlotField)
  const saveRisks = useCallback((risks: Risk[]) => {
    savePlotField('risks', risks)
  }, [savePlotField])

  // Save a group option (primary property select option) — immediate via updateOption
  const saveGroupOption = useCallback((optionId: string, updates: Record<string, unknown>) => {
    usePlotConfigStore.getState().updateOption(optionId, updates as { label?: string; color?: string; value?: string })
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

  return { savePlotField, saveGroupOption, saveRisks, flush }
}
