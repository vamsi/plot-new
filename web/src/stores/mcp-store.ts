import { create } from 'zustand'
import { api } from '@/lib/api'
import type { McpServer, McpServerCreate, McpServerUpdate, McpTool } from '@/types'

interface McpState {
  servers: McpServer[]
  serversLoading: boolean
  testResult: McpTool[] | null
  testLoading: boolean
  testError: string | null
}

interface McpActions {
  fetchServers: () => Promise<void>
  addServer: (data: McpServerCreate) => Promise<McpServer>
  updateServer: (instanceId: string, data: McpServerUpdate) => Promise<void>
  removeServer: (instanceId: string) => Promise<void>
  testConnection: (data: { server_url: string; auth_token?: string; auth_header_name?: string; auth_header_prefix?: string }) => Promise<McpTool[]>
  clearTestResult: () => void
  discoverOAuth: (serverUrl: string) => Promise<{ authorization_endpoint: string; scopes_supported: string[]; requires_registration: boolean } | null>
  refreshServer: (instanceId: string) => Promise<void>
}

export const useMcpStore = create<McpState & McpActions>((set) => ({
  servers: [],
  serversLoading: false,
  testResult: null,
  testLoading: false,
  testError: null,

  fetchServers: async () => {
    set({ serversLoading: true })
    try {
      const servers = await api.getMcpServers()
      set({ servers, serversLoading: false })
    } catch {
      set({ serversLoading: false })
    }
  },

  addServer: async (data) => {
    const server = await api.addMcpServer(data)
    set((state) => ({ servers: [server, ...state.servers] }))
    return server
  },

  updateServer: async (instanceId, data) => {
    const updated = await api.updateMcpServer(instanceId, data)
    set((state) => ({
      servers: state.servers.map((s) => (s.id === instanceId ? updated : s)),
    }))
  },

  removeServer: async (instanceId) => {
    await api.removeMcpServer(instanceId)
    set((state) => ({
      servers: state.servers.filter((s) => s.id !== instanceId),
    }))
  },

  testConnection: async (data) => {
    set({ testLoading: true, testError: null, testResult: null })
    try {
      const tools = await api.testMcpConnection(data)
      set({ testResult: tools, testLoading: false })
      return tools
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Connection failed'
      set({ testError: message, testLoading: false })
      throw e
    }
  },

  clearTestResult: () => {
    set({ testResult: null, testError: null })
  },

  discoverOAuth: async (serverUrl) => {
    try {
      return await api.discoverMcpOAuth({ server_url: serverUrl })
    } catch {
      return null
    }
  },

  refreshServer: async (_instanceId) => {
    // Re-fetch all servers to get updated state after OAuth
    const servers = await api.getMcpServers()
    set({ servers })
  },
}))
