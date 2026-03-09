// =============================================================================
// AGENT STORE — Custom Agents state management
// =============================================================================

import { create } from 'zustand'
import { api } from '@/lib/api'
import type { CustomAgent, AgentRun, CreateAgentData, UpdateAgentData } from '@/types'

interface AgentState {
  agents: CustomAgent[]
  agentsLoading: boolean
  selectedAgent: CustomAgent | null
  runs: AgentRun[]
  runsLoading: boolean

  // Actions
  fetchAgents: (params?: { plot_id?: string }) => Promise<void>
  fetchAgent: (agentId: string) => Promise<void>
  createAgent: (data: CreateAgentData) => Promise<CustomAgent | null>
  updateAgent: (agentId: string, data: UpdateAgentData) => Promise<boolean>
  deleteAgent: (agentId: string) => Promise<boolean>
  regenerateWebhook: (agentId: string) => Promise<{ webhook_url: string; webhook_token: string } | null>
  testAgent: (agentId: string, payload?: Record<string, unknown>) => Promise<AgentRun | null>
  fetchRuns: (agentId: string, params?: { limit?: number; offset?: number }) => Promise<void>
  clearSelected: () => void
}

export const useAgentStore = create<AgentState>((set) => ({
  agents: [],
  agentsLoading: false,
  selectedAgent: null,
  runs: [],
  runsLoading: false,

  fetchAgents: async (params) => {
    set({ agentsLoading: true })
    try {
      const agents = await api.getAgents(params)
      set({ agents, agentsLoading: false })
    } catch {
      set({ agentsLoading: false })
    }
  },

  fetchAgent: async (agentId: string) => {
    try {
      const agent = await api.getAgent(agentId)
      set({ selectedAgent: agent })
    } catch {
      set({ selectedAgent: null })
    }
  },

  createAgent: async (data: CreateAgentData) => {
    try {
      const agent = await api.createAgent(data)
      set((state) => ({ agents: [agent, ...state.agents] }))
      return agent
    } catch {
      return null
    }
  },

  updateAgent: async (agentId: string, data: UpdateAgentData) => {
    try {
      const updated = await api.updateAgent(agentId, data)
      set((state) => ({
        agents: state.agents.map((a) => (a.id === agentId ? updated : a)),
        selectedAgent: state.selectedAgent?.id === agentId ? updated : state.selectedAgent,
      }))
      return true
    } catch {
      return false
    }
  },

  deleteAgent: async (agentId: string) => {
    try {
      await api.deleteAgent(agentId)
      set((state) => ({
        agents: state.agents.filter((a) => a.id !== agentId),
        selectedAgent: state.selectedAgent?.id === agentId ? null : state.selectedAgent,
      }))
      return true
    } catch {
      return false
    }
  },

  regenerateWebhook: async (agentId: string) => {
    try {
      const result = await api.regenerateAgentWebhook(agentId)
      set((state) => ({
        agents: state.agents.map((a) =>
          a.id === agentId ? { ...a, webhook_url: result.webhook_url, webhook_token: result.webhook_token } : a
        ),
        selectedAgent:
          state.selectedAgent?.id === agentId
            ? { ...state.selectedAgent, webhook_url: result.webhook_url, webhook_token: result.webhook_token }
            : state.selectedAgent,
      }))
      return result
    } catch {
      return null
    }
  },

  testAgent: async (agentId: string, payload?: Record<string, unknown>) => {
    try {
      const run = await api.testAgent(agentId, payload)
      // Prepend to runs list
      set((state) => ({
        runs: [run, ...state.runs],
        selectedAgent: state.selectedAgent?.id === agentId
          ? { ...state.selectedAgent, run_count: (state.selectedAgent.run_count || 0) + 1, last_run_at: run.started_at }
          : state.selectedAgent,
      }))
      return run
    } catch {
      return null
    }
  },

  fetchRuns: async (agentId: string, params) => {
    set({ runsLoading: true })
    try {
      const newRuns = await api.getAgentRuns(agentId, params)
      set((state) => ({
        runs: params?.offset ? [...state.runs, ...newRuns] : newRuns,
        runsLoading: false,
      }))
    } catch {
      set({ runsLoading: false })
    }
  },

  clearSelected: () => set({ selectedAgent: null, runs: [] }),
}))
