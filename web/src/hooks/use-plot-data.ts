// =============================================================================
// usePlotData
// Fetches plot + tasks, handles redirect on generating status, builds plot memo
// =============================================================================

import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import type { Task } from '@/types'

interface UsePlotDataOptions {
  plotId: string | undefined
}

export function usePlotData({ plotId }: UsePlotDataOptions) {
  const navigate = useNavigate()

  const currentPlot = useActivePlotStore((state) => state.currentPlot)
  const tasks = useActivePlotStore((state) => state.tasks)
  const isLoading = useActivePlotStore((state) => state.isLoading)
  const error = useActivePlotStore((state) => state.error)
  const fetchPlot = useActivePlotStore((state) => state.fetchPlot)
  const clearCurrentPlot = useActivePlotStore((state) => state.clearCurrentPlot)
  const toggleFavorite = usePlotLibraryStore((state) => state.toggleFavorite)

  // Ref to track the current plotId being fetched (prevents duplicate calls)
  const fetchedPlotIdRef = useRef<string | null>(null)

  // Fetch plot from API
  useEffect(() => {
    if (plotId && fetchedPlotIdRef.current !== plotId) {
      fetchedPlotIdRef.current = plotId
      fetchPlot(plotId)
    }
    return () => {
      clearCurrentPlot()
      fetchedPlotIdRef.current = null
    }
  }, [plotId, fetchPlot, clearCurrentPlot])

  // Redirect to generating page if plot is still being generated
  useEffect(() => {
    if (currentPlot?.status === 'generating' && plotId) {
      navigate(`/plots/${plotId}/generating`, { replace: true })
    }
  }, [currentPlot?.status, plotId, navigate])

  // Build plot object with frontend shape
  const plot = useMemo(() => {
    if (!currentPlot) return null

    return {
      ...currentPlot,
      tasks: tasks,
      risks: currentPlot.risks || [],
    }
  }, [currentPlot, tasks])

  // Computed stats
  const tasksComplete = useMemo(
    () => plot?.tasks.filter((c: Task) => c.status === 'done').length ?? 0,
    [plot]
  )
  const totalTasks = plot?.tasks.length ?? 0

  return {
    plot,
    currentPlot,
    tasks,
    isLoading,
    error,
    tasksComplete,
    totalTasks,
    toggleFavorite,
  }
}
