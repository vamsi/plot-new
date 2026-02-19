// =============================================================================
// useViewManager
// Manages views state, URL sync, view CRUD operations
// Server-first persistence with localStorage migration
// =============================================================================

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  createDefaultViews,
  DEFAULT_VIEW_CONFIG,
  filterTasks,
  sortTasks,
  type View,
  type ViewConfig,
} from '@/components/plot'
import { usePreferencesStore } from '@/stores/preferences-store'
import { api } from '@/lib/api'
import type { Task, LayoutType, Phase, PropertyDefinition } from '@/types'

interface UseViewManagerOptions {
  plotId?: string
  tasks: Task[]
  phases: Phase[]
  serverViews?: unknown[]
  plotLoaded?: boolean
  propertyDefinitions?: PropertyDefinition[]
}

/** Strip ephemeral searchQuery before persisting to server */
function stripEphemeral(views: View[]): View[] {
  return views.map(v => ({
    ...v,
    config: { ...v.config, searchQuery: '' },
  }))
}

export function useViewManager({ plotId, tasks, phases, serverViews, plotLoaded, propertyDefinitions }: UseViewManagerOptions) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { getPlotViews, setPlotViews } = usePreferencesStore()
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingViewsRef = useRef<View[] | null>(null)
  const initializedRef = useRef<string | null>(null)

  // All views (default + custom), initialized from server or localStorage
  const [views, setViews] = useState<View[]>(() => createDefaultViews())

  // Initialize views from server data or migrate from localStorage
  useEffect(() => {
    if (!plotId || !plotLoaded || initializedRef.current === plotId) return
    initializedRef.current = plotId

    // 1. Server has views -> use them
    if (serverViews && Array.isArray(serverViews) && serverViews.length > 0) {
      setViews(serverViews as View[])
      return
    }

    // 2. localStorage has views -> migrate to server
    const localViews = getPlotViews(plotId)
    if (localViews && localViews.length > 0) {
      setViews(localViews)
      // Seed server from localStorage, then clear localStorage entry
      const cleaned = stripEphemeral(localViews)
      api.updatePlotViews(plotId, cleaned)
        .then(() => {
          // Clear this plot's entry from localStorage preferences
          setPlotViews(plotId, [])
        })
        .catch(() => {
          // Silently fail -- views are still usable from local state
        })
      return
    }

    // 3. No saved views -> use defaults
    setViews(createDefaultViews())
  }, [plotId, plotLoaded, serverViews, getPlotViews, setPlotViews])

  // Debounced save to server on view changes
  const saveToServer = useCallback((updatedViews: View[]) => {
    if (!plotId) return
    pendingViewsRef.current = updatedViews
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      pendingViewsRef.current = null
      const cleaned = stripEphemeral(updatedViews)
      api.updatePlotViews(plotId, cleaned).catch(() => {})
    }, 1000)
  }, [plotId])

  // Flush pending saves on page unload (refresh/close) or unmount (SPA navigation)
  useEffect(() => {
    const flush = () => {
      const pending = pendingViewsRef.current
      if (!pending || !plotId) return
      pendingViewsRef.current = null
      api.flushPlotViews(plotId, stripEphemeral(pending))
    }

    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [plotId])

  // Active view ID from URL, default to first view
  const viewIdParam = searchParams.get('view')
  const activeViewId = views.find(v => v.id === viewIdParam)?.id ?? views[0]?.id ?? 'view-board'

  // Get active view
  const activeView = views.find(v => v.id === activeViewId) ?? views[0]

  // Select a view
  const handleViewSelect = useCallback((viewId: string) => {
    setSearchParams({ view: viewId }, { replace: true })
  }, [setSearchParams])

  // Update a view (layout, name, config, etc.)
  const handleViewUpdate = useCallback((viewId: string, updates: Partial<View>) => {
    setViews(prev => {
      const next = prev.map(v => v.id === viewId ? { ...v, ...updates } : v)
      saveToServer(next)
      return next
    })
  }, [saveToServer])

  // Update current view's config (from toolbar)
  const handleConfigChange = useCallback((newConfig: ViewConfig) => {
    if (activeView) {
      handleViewUpdate(activeView.id, { config: newConfig })
    }
  }, [activeView, handleViewUpdate])

  // Create a new view
  const handleViewCreate = useCallback((name: string, layout: LayoutType) => {
    const newView: View = {
      id: `view-${Date.now()}`,
      name,
      layout,
      config: { ...DEFAULT_VIEW_CONFIG },
    }
    setViews(prev => {
      const next = [...prev, newView]
      saveToServer(next)
      return next
    })
    setSearchParams({ view: newView.id }, { replace: true })
  }, [setSearchParams, saveToServer])

  // Delete a view
  const handleViewDelete = useCallback((viewId: string) => {
    const viewToDelete = views.find(v => v.id === viewId)
    if (viewToDelete?.isDefault) return

    setViews(prev => {
      const next = prev.filter(v => v.id !== viewId)
      saveToServer(next)
      return next
    })

    if (activeViewId === viewId) {
      const firstView = views.find(v => v.id !== viewId)
      if (firstView) {
        setSearchParams({ view: firstView.id }, { replace: true })
      }
    }
  }, [views, activeViewId, setSearchParams, saveToServer])

  // Filter and sort tasks using active view's config
  const filteredTasks = useMemo(
    () => activeView ? filterTasks(tasks, activeView.config) : tasks,
    [tasks, activeView]
  )

  const sortedTasks = useMemo(
    () => activeView ? sortTasks(filteredTasks, activeView.config.sort, phases, propertyDefinitions) : filteredTasks,
    [filteredTasks, activeView, phases, propertyDefinitions]
  )

  return {
    views,
    activeViewId,
    activeView,
    sortedTasks,
    handleViewSelect,
    handleViewUpdate,
    handleConfigChange,
    handleViewCreate,
    handleViewDelete,
  }
}
