// =============================================================================
// PREFERENCES STORE
// Manages user preferences (view configs, etc.)
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CONFIG } from '@/config'
import type { View } from '@/components/plot'

// =============================================================================
// MIGRATION: planViews → plotViews
// Reads old "planViews" key from persisted state and migrates to "plotViews".
// The plane_preferences localStorage key itself is NOT renamed.
// =============================================================================

let didMigrate = false

function migratePreferences(): void {
  if (didMigrate || typeof window === 'undefined') return
  didMigrate = true

  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.PREFERENCES)
    if (!raw) return

    const parsed = JSON.parse(raw)
    const state = parsed?.state
    if (!state) return

    // If old key exists and new key doesn't, migrate
    if (state.planViews && !state.plotViews) {
      state.plotViews = state.planViews
      delete state.planViews
      parsed.state = state
      localStorage.setItem(CONFIG.STORAGE_KEYS.PREFERENCES, JSON.stringify(parsed))
    }
  } catch {
    // Silently ignore migration errors
  }
}

// Run migration before store creation
migratePreferences()

// =============================================================================
// TYPES
// =============================================================================

interface PreferencesState {
  // Persisted view configs per plot
  plotViews: Record<string, View[]>
  setPlotViews: (plotId: string, views: View[]) => void
  getPlotViews: (plotId: string) => View[] | undefined
}

// =============================================================================
// STORE
// =============================================================================

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      plotViews: {},
      setPlotViews: (plotId, views) =>
        set((state) => ({
          plotViews: { ...state.plotViews, [plotId]: views },
        })),
      getPlotViews: (plotId) => get().plotViews[plotId],
    }),
    {
      name: CONFIG.STORAGE_KEYS.PREFERENCES,
    }
  )
)
