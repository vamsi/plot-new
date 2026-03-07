// =============================================================================
// PLOT LIBRARY STORE
// Manages the user's plot list, favorites, recents, and shared plots
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import { useActivePlotStore } from './active-plot-store'
import type { Plot } from '@/types'
import type { CreatePlotInput } from './active-plot-store'

// =============================================================================
// TYPES
// =============================================================================

interface PlotLibraryState {
  plots: Plot[]
  plotsTotal: number
  plotsLoading: boolean
  plotsError: string | null
  plotsCursor: string | null
  favorites: Plot[]
  favoritesLoading: boolean
  recentPlots: Plot[]
  recentPlotsLoading: boolean
  sharedPlots: Plot[]
  sharedPlotsLoading: boolean
}

interface PlotLibraryActions {
  fetchPlots: (options?: { limit?: number; lifecycle?: string }) => Promise<void>
  loadMorePlots: (options?: { lifecycle?: string }) => Promise<void>
  createPlot: (data: CreatePlotInput) => Promise<Plot | null>
  generatePlot: (goal: string) => Promise<Plot | null>
  deletePlot: (plotId: string) => Promise<boolean>
  duplicatePlot: (plotId: string, newName?: string) => Promise<Plot | null>
  completePlot: (plotId: string) => Promise<boolean>
  archivePlot: (plotId: string) => Promise<boolean>
  activatePlot: (plotId: string) => Promise<boolean>
  fetchFavorites: () => Promise<void>
  toggleFavorite: (plotId: string) => Promise<boolean>
  fetchRecentPlots: () => Promise<void>
  fetchSharedPlots: () => Promise<void>
  clearPlotsError: () => void
}

// =============================================================================
// STORE
// =============================================================================

export const usePlotLibraryStore = create<PlotLibraryState & PlotLibraryActions>()(
  (set, get) => ({
    // Initial state
    plots: [],
    plotsTotal: 0,
    plotsLoading: false,
    plotsError: null,
    plotsCursor: null,
    favorites: [],
    favoritesLoading: false,
    recentPlots: [],
    recentPlotsLoading: false,
    sharedPlots: [],
    sharedPlotsLoading: false,

    // -------------------------------------------------------------------------
    // Plot List Operations
    // -------------------------------------------------------------------------

    fetchPlots: async (options?: { limit?: number; lifecycle?: string }) => {
      set({ plotsLoading: true, plotsError: null })

      try {
        const result = await api.getPlots({
          is_template: false,
          limit: options?.limit,
          lifecycle: options?.lifecycle,
        })
        set({
          plots: result.items,
          plotsTotal: result.total,
          plotsCursor: result.next_cursor ?? null,
          plotsLoading: false,
        })
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to load plots'
        set({ plotsError: message, plotsLoading: false })
      }
    },

    loadMorePlots: async (options?: { lifecycle?: string }) => {
      const { plots, plotsCursor } = get()
      try {
        const result = await api.getPlots({
          is_template: false,
          lifecycle: options?.lifecycle,
          // Use cursor if available, fall back to offset
          ...(plotsCursor ? { cursor: plotsCursor } : { offset: plots.length }),
        })
        set({
          plots: [...plots, ...result.items],
          plotsTotal: result.total,
          plotsCursor: result.next_cursor ?? null,
        })
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to load more plots'
        set({ plotsError: message })
      }
    },

    createPlot: async (data: CreatePlotInput) => {
      try {
        const plot = await api.createPlot(data)
        set((state) => ({
          plots: [plot, ...state.plots],
        }))
        return plot
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to create plot'
        set({ plotsError: message })
        return null
      }
    },

    generatePlot: async (goal: string) => {
      try {
        const plot = await api.generatePlot({ goal })
        set((state) => ({
          plots: [plot, ...state.plots],
        }))
        return plot
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to generate plot'
        set({ plotsError: message })
        return null
      }
    },

    deletePlot: async (plotId: string) => {
      try {
        await api.deletePlot(plotId)
        set((state) => ({
          plots: state.plots.filter((p) => p.id !== plotId),
        }))
        // Clear active plot if it was deleted
        const active = useActivePlotStore.getState()
        if (active.currentPlot?.id === plotId) {
          active.setCurrentPlot(null)
        }
        return true
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to delete plot'
        set({ plotsError: message })
        return false
      }
    },

    duplicatePlot: async (plotId: string, newName?: string) => {
      try {
        const plot = await api.duplicatePlot(plotId, newName)
        set((state) => ({
          plots: [plot, ...state.plots],
        }))
        return plot
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to duplicate plot'
        set({ plotsError: message })
        return null
      }
    },

    // -------------------------------------------------------------------------
    // Lifecycle Operations
    // -------------------------------------------------------------------------

    completePlot: async (plotId: string) => {
      try {
        await api.completePlot(plotId)
        set((state) => ({
          plots: state.plots.filter((p) => p.id !== plotId),
        }))
        return true
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to complete plot'
        set({ plotsError: message })
        return false
      }
    },

    archivePlot: async (plotId: string) => {
      try {
        await api.archivePlot(plotId)
        set((state) => ({
          plots: state.plots.filter((p) => p.id !== plotId),
        }))
        return true
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to archive plot'
        set({ plotsError: message })
        return false
      }
    },

    activatePlot: async (plotId: string) => {
      try {
        await api.activatePlot(plotId)
        set((state) => ({
          plots: state.plots.filter((p) => p.id !== plotId),
        }))
        return true
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to activate plot'
        set({ plotsError: message })
        return false
      }
    },

    // -------------------------------------------------------------------------
    // Favorites
    // -------------------------------------------------------------------------

    fetchFavorites: async () => {
      set({ favoritesLoading: true })
      try {
        const result = await api.getPlots({ is_favorite: true })
        set({ favorites: result.items, favoritesLoading: false })
      } catch {
        set({ favoritesLoading: false })
      }
    },

    toggleFavorite: async (plotId: string) => {
      const { plots, favorites } = get()
      const active = useActivePlotStore.getState()
      const { currentPlot } = active
      // plotId may be a UUID or a plot key (from URL params) — match both
      const plot = plots.find((p) => p.id === plotId || p.key === plotId) || currentPlot
      if (!plot) return false

      // Normalize to UUID for all subsequent comparisons
      const id = plot.id
      const newValue = !plot.is_favorite
      const updater = (p: Plot) => p.id === id ? { ...p, is_favorite: newValue } : p

      // Optimistic update — library state
      set({
        plots: plots.map(updater),
        favorites: newValue
          ? [...favorites, { ...plot, is_favorite: true }]
          : favorites.filter((f) => f.id !== id),
      })
      // Optimistic update — active plot state
      if (currentPlot?.id === id) {
        active.setCurrentPlot({ ...currentPlot, is_favorite: newValue })
      }

      try {
        await api.toggleFavorite(id)
        return true
      } catch {
        // Revert library state
        const revert = (p: Plot) => p.id === id ? { ...p, is_favorite: !newValue } : p
        set({
          plots: get().plots.map(revert),
          favorites: !newValue
            ? [...get().favorites, { ...plot, is_favorite: true }]
            : get().favorites.filter((f) => f.id !== id),
        })
        // Revert active plot state
        const activeNow = useActivePlotStore.getState()
        if (activeNow.currentPlot?.id === id) {
          activeNow.setCurrentPlot({ ...activeNow.currentPlot, is_favorite: !newValue })
        }
        return false
      }
    },

    // -------------------------------------------------------------------------
    // Recent Plots
    // -------------------------------------------------------------------------

    fetchRecentPlots: async () => {
      set({ recentPlotsLoading: true })
      try {
        const result = await api.getPlots({ limit: 25 })
        set({ recentPlots: result.items, recentPlotsLoading: false })
      } catch {
        set({ recentPlotsLoading: false })
      }
    },

    // -------------------------------------------------------------------------
    // Shared with me
    // -------------------------------------------------------------------------

    fetchSharedPlots: async () => {
      set({ sharedPlotsLoading: true })
      try {
        const result = await api.getSharedPlots()
        set({ sharedPlots: result.items, sharedPlotsLoading: false })
      } catch {
        set({ sharedPlotsLoading: false })
      }
    },

    clearPlotsError: () => set({ plotsError: null }),
  })
)
