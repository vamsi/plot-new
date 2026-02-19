// =============================================================================
// PLOT COLLABORATION STORE
// Manages collaborators for the current plot
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { PlotCollaborator } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface PlotCollaborationState {
  collaborators: PlotCollaborator[]
  collaboratorsLoading: boolean
}

interface PlotCollaborationActions {
  fetchCollaborators: (plotId: string) => Promise<void>
  addCollaborator: (plotId: string, email: string, role?: string) => Promise<PlotCollaborator | null>
  updateCollaborator: (plotId: string, collaboratorId: string, role: string) => Promise<boolean>
  removeCollaborator: (plotId: string, collaboratorId: string) => Promise<boolean>
}

// =============================================================================
// STORE
// =============================================================================

export const usePlotCollaborationStore = create<PlotCollaborationState & PlotCollaborationActions>()(
  (set, get) => ({
    // Initial state
    collaborators: [],
    collaboratorsLoading: false,

    fetchCollaborators: async (plotId: string) => {
      set({ collaboratorsLoading: true })
      try {
        const collaborators = await api.getCollaborators(plotId)
        set({ collaborators, collaboratorsLoading: false })
      } catch {
        set({ collaboratorsLoading: false })
      }
    },

    addCollaborator: async (plotId: string, email: string, role?: string) => {
      try {
        const collaborator = await api.addCollaborator(plotId, { email, role })
        set((state) => ({ collaborators: [...state.collaborators, collaborator] }))
        return collaborator
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to add collaborator'
        throw new Error(message)
      }
    },

    updateCollaborator: async (plotId: string, collaboratorId: string, role: string) => {
      // Optimistic update
      const { collaborators } = get()
      set({
        collaborators: collaborators.map((c) =>
          c.id === collaboratorId ? { ...c, role: role as PlotCollaborator['role'] } : c
        ),
      })
      try {
        await api.updateCollaborator(plotId, collaboratorId, { role })
        return true
      } catch {
        // Revert
        set({ collaborators })
        return false
      }
    },

    removeCollaborator: async (plotId: string, collaboratorId: string) => {
      const { collaborators } = get()
      // Optimistic removal
      set({ collaborators: collaborators.filter((c) => c.id !== collaboratorId) })
      try {
        await api.removeCollaborator(plotId, collaboratorId)
        return true
      } catch {
        // Revert
        set({ collaborators })
        return false
      }
    },
  })
)
