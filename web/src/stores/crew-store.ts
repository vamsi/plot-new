// =============================================================================
// CREW STORE — Per-plot crew member state management
// =============================================================================

import { create } from 'zustand'
import { api } from '@/lib/api'
import type { CrewMember, CrewMemberUpdate, AgentRun } from '@/types'

interface CrewState {
  members: CrewMember[]
  loading: boolean
  selectedRole: string | null
  triggerLoading: boolean

  // Actions
  fetchCrew: (plotId: string) => Promise<void>
  updateCrewMember: (plotId: string, role: string, data: CrewMemberUpdate) => Promise<boolean>
  triggerCrew: (plotId: string, task?: string, context?: Record<string, unknown>) => Promise<AgentRun | null>
  triggerCrewMember: (plotId: string, role: string, task?: string, context?: Record<string, unknown>) => Promise<AgentRun | null>
  selectRole: (role: string | null) => void
  clear: () => void
}

export const useCrewStore = create<CrewState>((set) => ({
  members: [],
  loading: false,
  selectedRole: null,
  triggerLoading: false,

  fetchCrew: async (plotId: string) => {
    set({ loading: true })
    try {
      const members = await api.getPlotCrew(plotId)
      set({ members, loading: false })
    } catch {
      set({ loading: false })
    }
  },

  updateCrewMember: async (plotId: string, role: string, data: CrewMemberUpdate) => {
    try {
      const updated = await api.updateCrewMember(plotId, role, data)
      set((state) => ({
        members: state.members.map((m) =>
          m.role === role ? { ...m, ...updated } : m
        ),
      }))
      return true
    } catch {
      return false
    }
  },

  triggerCrew: async (plotId: string, task?: string, context?: Record<string, unknown>) => {
    set({ triggerLoading: true })
    try {
      const run = await api.triggerPlotCrew(plotId, task, context)
      // Refresh crew to get updated run counts
      const members = await api.getPlotCrew(plotId)
      set({ members, triggerLoading: false })
      return run
    } catch {
      set({ triggerLoading: false })
      return null
    }
  },

  triggerCrewMember: async (plotId: string, role: string, task?: string, context?: Record<string, unknown>) => {
    set({ triggerLoading: true })
    try {
      const run = await api.triggerCrewMember(plotId, role, task, context)
      const members = await api.getPlotCrew(plotId)
      set({ members, triggerLoading: false })
      return run
    } catch {
      set({ triggerLoading: false })
      return null
    }
  },

  selectRole: (role) => set({ selectedRole: role }),

  clear: () => set({ members: [], selectedRole: null, loading: false, triggerLoading: false }),
}))
