// =============================================================================
// SPACE STORE
// Manages spaces, sections, plot membership, and collaborators
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { Space, SpaceListItem, SpaceSection, SpacePlotInfo, SpaceCollaborator, CreateSpaceData, UpdateSpaceData } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface SpaceState {
  spaces: SpaceListItem[]
  spacesLoading: boolean
  currentSpace: Space | null
  currentSpaceLoading: boolean
  collaborators: SpaceCollaborator[]
  collaboratorsLoading: boolean
}

interface SpaceActions {
  // Space CRUD
  fetchSpaces: () => Promise<void>
  fetchSpace: (spaceId: string) => Promise<void>
  createSpace: (data: CreateSpaceData) => Promise<Space | null>
  updateSpace: (spaceId: string, data: UpdateSpaceData) => Promise<void>
  deleteSpace: (spaceId: string) => Promise<boolean>
  toggleFavorite: (spaceId: string) => Promise<void>
  clearCurrentSpace: () => void

  // Sections
  createSection: (spaceId: string, name: string) => Promise<SpaceSection | null>
  updateSection: (sectionId: string, data: { name?: string; position?: number }) => Promise<void>
  deleteSection: (sectionId: string) => Promise<void>
  reorderSections: (spaceId: string, sections: Array<{ id: string; position: number }>) => Promise<void>

  // Plot membership
  addPlot: (spaceId: string, plotId: string, sectionId?: string) => Promise<SpacePlotInfo | null>
  movePlot: (spaceId: string, plotId: string, data: { section_id?: string | null; position?: number }) => Promise<void>
  removePlot: (spaceId: string, plotId: string) => Promise<void>

  // Collaborators
  fetchCollaborators: (spaceId: string) => Promise<void>
  addCollaborator: (spaceId: string, email: string, role?: string) => Promise<SpaceCollaborator | null>
  updateCollaborator: (spaceId: string, collaboratorId: string, role: string) => Promise<boolean>
  removeCollaborator: (spaceId: string, collaboratorId: string) => Promise<boolean>
}

// =============================================================================
// STORE
// =============================================================================

export const useSpaceStore = create<SpaceState & SpaceActions>()(
  (set, get) => ({
    // Initial state
    spaces: [],
    spacesLoading: false,
    currentSpace: null,
    currentSpaceLoading: false,
    collaborators: [],
    collaboratorsLoading: false,

    // ── Space CRUD ──

    fetchSpaces: async () => {
      set({ spacesLoading: true })
      try {
        const spaces = await api.getSpaces()
        set({ spaces, spacesLoading: false })
      } catch (err) {
        console.error('Failed to fetch spaces:', err)
        set({ spacesLoading: false })
      }
    },

    fetchSpace: async (spaceId: string) => {
      set({ currentSpaceLoading: true })
      try {
        const space = await api.getSpace(spaceId)
        set({ currentSpace: space, currentSpaceLoading: false })
      } catch (err) {
        console.error('Failed to fetch space:', err)
        set({ currentSpace: null, currentSpaceLoading: false })
      }
    },

    createSpace: async (data: CreateSpaceData) => {
      try {
        const space = await api.createSpace(data)
        set((state) => ({ spaces: [{ ...space, plot_count: 0, collaborator_count: 0 }, ...state.spaces] }))
        return space
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to create space'
        throw new Error(message)
      }
    },

    updateSpace: async (spaceId: string, data: UpdateSpaceData) => {
      try {
        const updated = await api.updateSpace(spaceId, data)
        set((state) => ({
          currentSpace: state.currentSpace?.id === spaceId ? updated : state.currentSpace,
          spaces: state.spaces.map((s) => s.id === spaceId ? { ...s, ...data } : s),
        }))
      } catch (err) {
        console.error('Failed to update space:', err)
      }
    },

    deleteSpace: async (spaceId: string) => {
      try {
        await api.deleteSpace(spaceId)
        set((state) => ({
          spaces: state.spaces.filter((s) => s.id !== spaceId),
          currentSpace: state.currentSpace?.id === spaceId ? null : state.currentSpace,
        }))
        return true
      } catch (err) {
        console.error('Failed to delete space:', err)
        return false
      }
    },

    toggleFavorite: async (spaceId: string) => {
      // Optimistic
      set((state) => ({
        spaces: state.spaces.map((s) => s.id === spaceId ? { ...s, is_favorite: !s.is_favorite } : s),
        currentSpace: state.currentSpace?.id === spaceId
          ? { ...state.currentSpace, is_favorite: !state.currentSpace.is_favorite }
          : state.currentSpace,
      }))
      try {
        await api.toggleSpaceFavorite(spaceId)
      } catch (err) {
        console.error('Failed to toggle favorite:', err)
        // Revert
        set((state) => ({
          spaces: state.spaces.map((s) => s.id === spaceId ? { ...s, is_favorite: !s.is_favorite } : s),
          currentSpace: state.currentSpace?.id === spaceId
            ? { ...state.currentSpace, is_favorite: !state.currentSpace.is_favorite }
            : state.currentSpace,
        }))
      }
    },

    clearCurrentSpace: () => set({ currentSpace: null, collaborators: [] }),

    // ── Sections ──

    createSection: async (spaceId: string, name: string) => {
      try {
        const section = await api.createSection(spaceId, { name })
        // Refresh space to get updated sections
        const space = await api.getSpace(spaceId)
        set({ currentSpace: space })
        return section
      } catch (err) {
        console.error('Failed to create section:', err)
        return null
      }
    },

    updateSection: async (sectionId: string, data) => {
      try {
        await api.updateSection(sectionId, data)
        const { currentSpace } = get()
        if (currentSpace) {
          const space = await api.getSpace(currentSpace.id)
          set({ currentSpace: space })
        }
      } catch (err) {
        console.error('Failed to update section:', err)
      }
    },

    deleteSection: async (sectionId: string) => {
      try {
        await api.deleteSection(sectionId)
        const { currentSpace } = get()
        if (currentSpace) {
          const space = await api.getSpace(currentSpace.id)
          set({ currentSpace: space })
        }
      } catch (err) {
        console.error('Failed to delete section:', err)
      }
    },

    reorderSections: async (spaceId: string, sections) => {
      try {
        await api.reorderSections(spaceId, sections)
      } catch (err) {
        console.error('Failed to reorder sections:', err)
      }
    },

    // ── Plot membership ──

    addPlot: async (spaceId: string, plotId: string, sectionId?: string) => {
      try {
        const spacePlot = await api.addPlotToSpace(spaceId, { plot_id: plotId, section_id: sectionId })
        // Refresh space
        const space = await api.getSpace(spaceId)
        set({ currentSpace: space })
        return spacePlot
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to add plot'
        throw new Error(message)
      }
    },

    movePlot: async (spaceId: string, plotId: string, data) => {
      try {
        await api.movePlotInSpace(spaceId, plotId, data)
        const space = await api.getSpace(spaceId)
        set({ currentSpace: space })
      } catch (err) {
        console.error('Failed to move plot:', err)
      }
    },

    removePlot: async (spaceId: string, plotId: string) => {
      // Let the API error propagate so callers can show appropriate feedback
      await api.removePlotFromSpace(spaceId, plotId)
      try {
        const space = await api.getSpace(spaceId)
        set({ currentSpace: space })
      } catch (err) {
        console.error('Failed to refresh space after removing plot:', err)
      }
    },

    // ── Collaborators ──

    fetchCollaborators: async (spaceId: string) => {
      set({ collaboratorsLoading: true })
      try {
        const collaborators = await api.getSpaceCollaborators(spaceId)
        set({ collaborators, collaboratorsLoading: false })
      } catch (err) {
        console.error('Failed to fetch collaborators:', err)
        set({ collaboratorsLoading: false })
      }
    },

    addCollaborator: async (spaceId: string, email: string, role?: string) => {
      try {
        const collaborator = await api.addSpaceCollaborator(spaceId, { email, role })
        set((state) => ({ collaborators: [...state.collaborators, collaborator] }))
        return collaborator
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to add collaborator'
        throw new Error(message)
      }
    },

    updateCollaborator: async (spaceId: string, collaboratorId: string, role: string) => {
      const { collaborators } = get()
      set({
        collaborators: collaborators.map((c) =>
          c.id === collaboratorId ? { ...c, role: role as SpaceCollaborator['role'] } : c
        ),
      })
      try {
        await api.updateSpaceCollaborator(spaceId, collaboratorId, { role })
        return true
      } catch (err) {
        console.error('Failed to update collaborator:', err)
        set({ collaborators })
        return false
      }
    },

    removeCollaborator: async (spaceId: string, collaboratorId: string) => {
      const { collaborators } = get()
      set({ collaborators: collaborators.filter((c) => c.id !== collaboratorId) })
      try {
        await api.removeSpaceCollaborator(spaceId, collaboratorId)
        return true
      } catch (err) {
        console.error('Failed to remove collaborator:', err)
        set({ collaborators })
        return false
      }
    },
  })
)
