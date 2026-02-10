// =============================================================================
// PREFERENCES STORE
// Manages user preferences (view configs, etc.)
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CONFIG } from '@/config'
import type { View } from '@/components/plan'

// =============================================================================
// TYPES
// =============================================================================

interface PreferencesState {
  // Persisted view configs per plan
  planViews: Record<string, View[]>
  setPlanViews: (planId: string, views: View[]) => void
  getPlanViews: (planId: string) => View[] | undefined
}

// =============================================================================
// STORE
// =============================================================================

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      planViews: {},
      setPlanViews: (planId, views) =>
        set((state) => ({
          planViews: { ...state.planViews, [planId]: views },
        })),
      getPlanViews: (planId) => get().planViews[planId],
    }),
    {
      name: CONFIG.STORAGE_KEYS.PREFERENCES,
    }
  )
)
