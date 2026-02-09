// =============================================================================
// PREFERENCES STORE
// Manages user preferences (agent position, view configs, etc.)
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CONFIG } from '@/config'
import type { View } from '@/components/plan'

// =============================================================================
// TYPES
// =============================================================================

type AgentPosition = 'left' | 'right'

interface PreferencesState {
  agentPosition: AgentPosition
  setAgentPosition: (position: AgentPosition) => void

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
      agentPosition: 'right',
      setAgentPosition: (agentPosition) => set({ agentPosition }),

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
