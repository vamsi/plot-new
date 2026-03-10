import { create } from 'zustand'
import { api } from '@/lib/api'
import type { Automation, AutomationRun, AutomationTemplate, AutomationUpdate } from '@/types'

interface AutomationState {
  automations: Automation[]
  loading: boolean
  error: string | null
  runs: AutomationRun[]
  runsLoading: boolean
  templates: AutomationTemplate[]
  templatesLoading: boolean

  fetchAutomations: (plotId: string) => Promise<void>
  createAutomation: (plotId: string, data: {
    template_key: string
    name?: string
    icon?: string
    prompt?: string
    trigger_type?: string
    trigger_config?: Record<string, unknown>
  }) => Promise<Automation>
  updateAutomation: (automationId: string, data: AutomationUpdate) => Promise<void>
  deleteAutomation: (automationId: string) => Promise<void>
  testAutomation: (automationId: string) => Promise<AutomationRun>
  fetchRuns: (automationId: string, params?: { limit?: number; offset?: number }) => Promise<void>
  fetchTemplates: () => Promise<void>
  clear: () => void
}

export const useAutomationStore = create<AutomationState>((set, get) => ({
  automations: [],
  loading: false,
  error: null,
  runs: [],
  runsLoading: false,
  templates: [],
  templatesLoading: false,

  fetchAutomations: async (plotId) => {
    set({ loading: true, error: null })
    try {
      const automations = await api.getAutomations(plotId)
      set({ automations, loading: false })
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : 'Failed to load automations' })
    }
  },

  createAutomation: async (plotId, data) => {
    const automation = await api.createAutomation(plotId, data)
    set({ automations: [automation, ...get().automations] })
    return automation
  },

  updateAutomation: async (automationId, data) => {
    const updated = await api.updateAutomation(automationId, data)
    set({
      automations: get().automations.map(a =>
        a.id === automationId ? updated : a
      ),
    })
  },

  deleteAutomation: async (automationId) => {
    await api.deleteAutomation(automationId)
    set({
      automations: get().automations.filter(a => a.id !== automationId),
    })
  },

  testAutomation: async (automationId) => {
    const run = await api.testAutomation(automationId)
    // Refresh the automation to get updated stats
    set({
      automations: get().automations.map(a =>
        a.id === automationId
          ? { ...a, run_count: (a.run_count || 0) + 1, last_run_at: new Date().toISOString(), last_status: run.status }
          : a
      ),
    })
    return run
  },

  fetchRuns: async (automationId, params) => {
    set({ runsLoading: true })
    try {
      const runs = await api.getAutomationRuns(automationId, params)
      set({ runs, runsLoading: false })
    } catch {
      set({ runsLoading: false })
    }
  },

  fetchTemplates: async () => {
    set({ templatesLoading: true })
    try {
      const templates = await api.getAutomationTemplates()
      set({ templates, templatesLoading: false })
    } catch {
      set({ templatesLoading: false })
    }
  },

  clear: () => set({
    automations: [],
    loading: false,
    error: null,
    runs: [],
    runsLoading: false,
  }),
}))
