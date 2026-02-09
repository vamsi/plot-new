// =============================================================================
// useViewManager
// Manages views state, URL sync, view CRUD operations
// =============================================================================

import { useState, useCallback, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  createDefaultViews,
  DEFAULT_VIEW_CONFIG,
  filterCards,
  sortCards,
  type View,
  type ViewConfig,
} from '@/components/plan'
import { usePreferencesStore } from '@/stores/preferences-store'
import type { Card, LayoutType, Phase } from '@/types'

interface UseViewManagerOptions {
  planId?: string
  cards: Card[]
  phases: Phase[]
}

export function useViewManager({ planId, cards, phases }: UseViewManagerOptions) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { getPlanViews, setPlanViews } = usePreferencesStore()

  // All views (default + custom), restored from preferences if available
  const [views, setViews] = useState<View[]>(() => {
    if (planId) {
      const saved = getPlanViews(planId)
      if (saved && saved.length > 0) return saved
    }
    return createDefaultViews()
  })

  // Persist views when they change
  useEffect(() => {
    if (planId) {
      setPlanViews(planId, views)
    }
  }, [planId, views, setPlanViews])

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
    setViews(prev => prev.map(v =>
      v.id === viewId ? { ...v, ...updates } : v
    ))
  }, [])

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
    setViews(prev => [...prev, newView])
    setSearchParams({ view: newView.id }, { replace: true })
  }, [setSearchParams])

  // Delete a view
  const handleViewDelete = useCallback((viewId: string) => {
    const viewToDelete = views.find(v => v.id === viewId)
    if (viewToDelete?.isDefault) return

    setViews(prev => prev.filter(v => v.id !== viewId))

    if (activeViewId === viewId) {
      const firstView = views.find(v => v.id !== viewId)
      if (firstView) {
        setSearchParams({ view: firstView.id }, { replace: true })
      }
    }
  }, [views, activeViewId, setSearchParams])

  // Filter and sort cards using active view's config
  const filteredCards = useMemo(
    () => activeView ? filterCards(cards, activeView.config) : cards,
    [cards, activeView]
  )

  const sortedCards = useMemo(
    () => activeView ? sortCards(filteredCards, activeView.config.sort, phases) : filteredCards,
    [filteredCards, activeView, phases]
  )

  return {
    views,
    activeViewId,
    activeView,
    sortedCards,
    handleViewSelect,
    handleViewUpdate,
    handleConfigChange,
    handleViewCreate,
    handleViewDelete,
  }
}
