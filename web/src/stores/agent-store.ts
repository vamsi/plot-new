// =============================================================================
// AGENT STORE — Custom Agents state management
// =============================================================================

import { create } from 'zustand'
import { api } from '@/lib/api'
import type { CustomAgent, AgentExecution, CreateAgentData, UpdateAgentData } from '@/types'

interface AgentState {
  agents: CustomAgent[]
  agentsLoading: boolean
  selectedAgent: CustomAgent | null
  executions: AgentExecution[]
  executionsLoading: boolean

  // Actions
  fetchAgents: (params?: { plot_id?: string }) => Promise<void>
  fetchAgent: (agentId: string) => Promise<void>
  createAgent: (data: CreateAgentData) => Promise<CustomAgent | null>
  updateAgent: (agentId: string, data: UpdateAgentData) => Promise<boolean>
  deleteAgent: (agentId: string) => Promise<boolean>
  regenerateWebhook: (agentId: string) => Promise<{ webhook_url: string; webhook_token: string } | null>
  testAgent: (agentId: string, payload?: Record<string, unknown>) => Promise<AgentExecution | null>
  fetchExecutions: (agentId: string, params?: { limit?: number; offset?: number }) => Promise<void>
  clearSelected: () => void
}

export const useAgentStore = create<AgentState>((set) => ({
  agents: [],
  agentsLoading: false,
  selectedAgent: null,
  executions: [],
  executionsLoading: false,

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
      const execution = await api.testAgent(agentId, payload)
      // Prepend to executions list
      set((state) => ({
        executions: [execution, ...state.executions],
        selectedAgent: state.selectedAgent?.id === agentId
          ? { ...state.selectedAgent, execution_count: (state.selectedAgent.execution_count || 0) + 1, last_executed_at: execution.started_at }
          : state.selectedAgent,
      }))
      return execution
    } catch {
      return null
    }
  },

  fetchExecutions: async (agentId: string, params) => {
    set({ executionsLoading: true })
    try {
      const newExecutions = await api.getAgentExecutions(agentId, params)
      set((state) => ({
        executions: params?.offset ? [...state.executions, ...newExecutions] : newExecutions,
        executionsLoading: false,
      }))
    } catch {
      set({ executionsLoading: false })
    }
  },

  clearSelected: () => set({ selectedAgent: null, executions: [] }),
}))
