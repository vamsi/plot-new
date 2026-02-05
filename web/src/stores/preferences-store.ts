// =============================================================================
// PREFERENCES STORE
// Manages user preferences (agent position, etc.)
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CONFIG } from '@/config'

// =============================================================================
// TYPES
// =============================================================================

type AgentPosition = 'left' | 'right'

interface PreferencesState {
  agentPosition: AgentPosition
  setAgentPosition: (position: AgentPosition) => void
}

// =============================================================================
// STORE
// =============================================================================

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      agentPosition: 'right',
      setAgentPosition: (agentPosition) => set({ agentPosition }),
    }),
    {
      name: CONFIG.STORAGE_KEYS.PREFERENCES,
    }
  )
)
