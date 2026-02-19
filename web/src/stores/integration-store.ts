import { create } from 'zustand'
import { api } from '@/lib/api'
import type {
  IntegrationProvider,
  IntegrationInstance,
  WebhookDelivery,
  IntegrationInstanceCreate,
  IntegrationInstanceUpdate,
  TestEventRequest,
} from '@/types'

interface IntegrationState {
  // Providers
  providers: IntegrationProvider[]
  providersLoading: boolean

  // Instances
  instances: IntegrationInstance[]
  instancesLoading: boolean

  // Deliveries (for selected instance)
  deliveries: WebhookDelivery[]
  deliveriesLoading: boolean

  // Selected
  selectedProvider: IntegrationProvider | null
  selectedInstance: IntegrationInstance | null
}

interface IntegrationActions {
  // Providers
  fetchProviders: (category?: string) => Promise<void>
  fetchProvider: (slug: string) => Promise<IntegrationProvider>

  // Instances
  fetchInstances: (params?: { plot_id?: string; scope?: string }) => Promise<void>
  installIntegration: (data: IntegrationInstanceCreate) => Promise<IntegrationInstance>
  updateInstance: (instanceId: string, data: IntegrationInstanceUpdate) => Promise<void>
  uninstallIntegration: (instanceId: string) => Promise<void>

  // Auth
  initiateOAuth: (instanceId: string) => Promise<string>
  storeApiKey: (instanceId: string, apiKey: string) => Promise<void>

  // Deliveries
  fetchDeliveries: (instanceId: string) => Promise<void>
  testIntegration: (instanceId: string, data?: TestEventRequest) => Promise<void>

  // Selection
  setSelectedProvider: (provider: IntegrationProvider | null) => void
  setSelectedInstance: (instance: IntegrationInstance | null) => void
}

export const useIntegrationStore = create<IntegrationState & IntegrationActions>((set) => ({
  // State
  providers: [],
  providersLoading: false,
  instances: [],
  instancesLoading: false,
  deliveries: [],
  deliveriesLoading: false,
  selectedProvider: null,
  selectedInstance: null,

  // Provider actions
  fetchProviders: async (category?: string) => {
    set({ providersLoading: true })
    try {
      const providers = await api.getIntegrationProviders(category)
      set({ providers, providersLoading: false })
    } catch {
      set({ providersLoading: false })
    }
  },

  fetchProvider: async (slug: string) => {
    const provider = await api.getIntegrationProvider(slug)
    set({ selectedProvider: provider })
    return provider
  },

  // Instance actions
  fetchInstances: async (params) => {
    set({ instancesLoading: true })
    try {
      const instances = await api.getIntegrationInstances(params)
      set({ instances, instancesLoading: false })
    } catch {
      set({ instancesLoading: false })
    }
  },

  installIntegration: async (data) => {
    const instance = await api.installIntegration(data)
    set((s) => ({ instances: [instance, ...s.instances] }))
    return instance
  },

  updateInstance: async (instanceId, data) => {
    const updated = await api.updateIntegrationInstance(instanceId, data)
    set((s) => ({
      instances: s.instances.map((i) => (i.id === instanceId ? updated : i)),
      selectedInstance: s.selectedInstance?.id === instanceId ? updated : s.selectedInstance,
    }))
  },

  uninstallIntegration: async (instanceId) => {
    await api.uninstallIntegration(instanceId)
    set((s) => ({
      instances: s.instances.filter((i) => i.id !== instanceId),
      selectedInstance: s.selectedInstance?.id === instanceId ? null : s.selectedInstance,
    }))
  },

  // Auth actions
  initiateOAuth: async (instanceId) => {
    const result = await api.initiateOAuth(instanceId)
    return result.authorization_url
  },

  storeApiKey: async (instanceId, apiKey) => {
    await api.storeApiKey(instanceId, apiKey)
    // Refresh instance to update has_credential
    const updated = await api.getIntegrationInstance(instanceId)
    set((s) => ({
      instances: s.instances.map((i) => (i.id === instanceId ? updated : i)),
      selectedInstance: s.selectedInstance?.id === instanceId ? updated : s.selectedInstance,
    }))
  },

  // Delivery actions
  fetchDeliveries: async (instanceId) => {
    set({ deliveriesLoading: true })
    try {
      const deliveries = await api.getDeliveries(instanceId)
      set({ deliveries, deliveriesLoading: false })
    } catch {
      set({ deliveriesLoading: false })
    }
  },

  testIntegration: async (instanceId, data) => {
    await api.testIntegration(instanceId, data)
    // Refresh deliveries after test
    const deliveries = await api.getDeliveries(instanceId)
    set({ deliveries })
  },

  // Selection
  setSelectedProvider: (provider) => set({ selectedProvider: provider }),
  setSelectedInstance: (instance) => set({ selectedInstance: instance }),
}))
