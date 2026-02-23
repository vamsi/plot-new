import { create } from 'zustand'
import { api } from '@/lib/api'
import type {
  IntegrationInstance,
  WebhookDelivery,
  IntegrationInstanceCreate,
  IntegrationInstanceUpdate,
  TestEventRequest,
} from '@/types'

interface IntegrationState {
  // Instances
  instances: IntegrationInstance[]
  instancesLoading: boolean

  // Deliveries (for selected instance)
  deliveries: WebhookDelivery[]
  deliveriesLoading: boolean

  // Selected
  selectedInstance: IntegrationInstance | null
}

interface IntegrationActions {
  // Instances
  fetchInstances: (params?: { plot_id?: string; scope?: string }) => Promise<void>
  installIntegration: (data: IntegrationInstanceCreate) => Promise<IntegrationInstance>
  updateInstance: (instanceId: string, data: IntegrationInstanceUpdate) => Promise<void>
  uninstallIntegration: (instanceId: string) => Promise<void>

  // Deliveries
  fetchDeliveries: (instanceId: string) => Promise<void>
  testIntegration: (instanceId: string, data?: TestEventRequest) => Promise<void>

  // Selection
  setSelectedInstance: (instance: IntegrationInstance | null) => void
}

export const useIntegrationStore = create<IntegrationState & IntegrationActions>((set) => ({
  // State
  instances: [],
  instancesLoading: false,
  deliveries: [],
  deliveriesLoading: false,
  selectedInstance: null,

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
  setSelectedInstance: (instance) => set({ selectedInstance: instance }),
}))
