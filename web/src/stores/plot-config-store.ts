// PLOT CONFIG STORE
// Manages property CRUD and property value operations.
// =============================================================================

import { create } from 'zustand'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { useActivePlotStore } from './active-plot-store'
import type { CreatePlotInput } from './active-plot-store'
export type { CreatePlotInput }
import type { PropertyDefinition, SelectOption } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface PlotConfigState {
  aiFillingProperties: Set<string>
}

interface PlotConfigActions {
  // Property operations
  createProperty: (plotId: string, data: { name: string; slug: string; property_type: string; options?: Array<{ value: string; label: string; color?: string; order?: number }> }) => Promise<PropertyDefinition | null>
  updateProperty: (propertyId: string, data: { name?: string; icon?: string; color?: string }) => Promise<boolean>
  deleteProperty: (propertyId: string) => Promise<boolean>
  createOption: (propertyId: string, data: { value: string; label: string; color?: string; order?: number }) => Promise<SelectOption | null>
  updateOption: (optionId: string, data: { label?: string; color?: string; value?: string }) => Promise<boolean>
  deleteOption: (optionId: string) => Promise<boolean>
  setPropertyValue: (taskId: string, propertyId: string, data: { value_option_id?: string; value_text?: string; value_number?: number; value_date?: string; value_bool?: boolean }) => Promise<boolean>
  setMultiSelectValues: (taskId: string, propertyId: string, optionIds: string[]) => Promise<boolean>
  startAIPropertyFill: (plotId: string, propertyId: string) => Promise<void>
}

// =============================================================================
// HELPERS
// =============================================================================

function getActivePlot() {
  return useActivePlotStore.getState()
}

// =============================================================================
// STORE
// =============================================================================

export const usePlotConfigStore = create<PlotConfigState & PlotConfigActions>()(
  (set, _get) => ({
    aiFillingProperties: new Set<string>(),

    // ---------------------------------------------------------------------------
    // Property Operations
    // ---------------------------------------------------------------------------

    createProperty: async (plotId, data) => {
      try {
        const prop = await api.createProperty(plotId, data)
        // Optimistic: add to currentPlot.property_definitions
        const { currentPlot } = getActivePlot()
        if (currentPlot) {
          useActivePlotStore.setState({
            currentPlot: {
              ...currentPlot,
              property_definitions: [...(currentPlot.property_definitions || []), prop],
            },
          })
        }
        return prop
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Failed to create property')
        return null
      }
    },

    updateProperty: async (propertyId, data) => {
      const { currentPlot } = getActivePlot()
      const prevDefs = currentPlot?.property_definitions || []

      // Optimistic: patch the definition in place
      if (currentPlot) {
        useActivePlotStore.setState({
          currentPlot: {
            ...currentPlot,
            property_definitions: prevDefs.map(pd =>
              pd.id === propertyId ? { ...pd, ...data } : pd
            ),
          },
        })
      }

      try {
        await api.updateProperty(propertyId, data)
        return true
      } catch (err) {
        // Revert
        if (currentPlot) useActivePlotStore.setState({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
        toast.error(err instanceof ApiError ? err.message : 'Failed to update property')
        return false
      }
    },

    deleteProperty: async (propertyId) => {
      const { currentPlot } = getActivePlot()
      const prevDefs = currentPlot?.property_definitions || []

      // Optimistic: remove from array
      if (currentPlot) {
        useActivePlotStore.setState({
          currentPlot: {
            ...currentPlot,
            property_definitions: prevDefs.filter(pd => pd.id !== propertyId),
          },
        })
      }

      try {
        await api.deleteProperty(propertyId)
        return true
      } catch (err) {
        // Revert
        if (currentPlot) useActivePlotStore.setState({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
        toast.error(err instanceof ApiError ? err.message : 'Failed to delete property')
        return false
      }
    },

    createOption: async (propertyId, data) => {
      try {
        const option = await api.createOption(propertyId, data)
        // Optimistic: add option to the matching property definition
        const { currentPlot } = getActivePlot()
        if (currentPlot) {
          useActivePlotStore.setState({
            currentPlot: {
              ...currentPlot,
              property_definitions: (currentPlot.property_definitions || []).map(pd =>
                pd.id === propertyId
                  ? { ...pd, options: [...(pd.options || []), option] }
                  : pd
              ),
            },
          })
        }
        return option
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Failed to create option')
        return null
      }
    },

    updateOption: async (optionId, data) => {
      const { currentPlot } = getActivePlot()
      const prevDefs = currentPlot?.property_definitions || []

      // Optimistic: patch the option in place
      if (currentPlot) {
        useActivePlotStore.setState({
          currentPlot: {
            ...currentPlot,
            property_definitions: prevDefs.map(pd => ({
              ...pd,
              options: (pd.options || []).map(o =>
                o.id === optionId ? { ...o, ...data } : o
              ),
            })),
          },
        })
      }

      try {
        await api.updateOption(optionId, data)
        return true
      } catch (err) {
        // Revert
        if (currentPlot) useActivePlotStore.setState({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
        toast.error(err instanceof ApiError ? err.message : 'Failed to update option')
        return false
      }
    },

    deleteOption: async (optionId) => {
      const { currentPlot } = getActivePlot()
      const prevDefs = currentPlot?.property_definitions || []

      // Optimistic: remove option from all property definitions
      if (currentPlot) {
        useActivePlotStore.setState({
          currentPlot: {
            ...currentPlot,
            property_definitions: prevDefs.map(pd => ({
              ...pd,
              options: (pd.options || []).filter(o => o.id !== optionId),
            })),
          },
        })
      }

      try {
        await api.deleteOption(optionId)
        return true
      } catch (err) {
        // Revert
        if (currentPlot) useActivePlotStore.setState({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
        toast.error(err instanceof ApiError ? err.message : 'Failed to delete option')
        return false
      }
    },

    setPropertyValue: async (taskId, propertyId, data) => {
      // Save previous state for rollback
      const prevTasks = getActivePlot().tasks

      // Optimistic update: apply value locally
      const optimisticValue: Record<string, unknown> = { value: true }
      if (data.value_text !== undefined) { optimisticValue.text = data.value_text; optimisticValue.value = data.value_text }
      if (data.value_number !== undefined) { optimisticValue.number = data.value_number; optimisticValue.value = data.value_number }
      if (data.value_date !== undefined) { optimisticValue.date = data.value_date; optimisticValue.value = data.value_date }
      if (data.value_bool !== undefined) { optimisticValue.bool = data.value_bool; optimisticValue.value = data.value_bool }
      if (data.value_option_id !== undefined) {
        // Find the option from property definitions for display
        const propDef = getActivePlot().currentPlot?.property_definitions?.find(pd => pd.id === propertyId)
        const opt = propDef?.options?.find(o => o.id === data.value_option_id)
        if (opt) {
          optimisticValue.option = { id: opt.id, value: opt.value, label: opt.label, color: opt.color }
          optimisticValue.value = opt.value
        }
      }

      useActivePlotStore.setState({
        tasks: prevTasks.map(t =>
          t.id === taskId
            ? { ...t, properties: { ...t.properties, [propertyId]: optimisticValue as never } }
            : t
        ),
      })

      try {
        await api.setPropertyValue(taskId, propertyId, data)
        return true
      } catch (err) {
        // Revert on failure
        useActivePlotStore.setState({ tasks: prevTasks })
        toast.error(err instanceof ApiError ? err.message : 'Failed to update property value')
        return false
      }
    },

    setMultiSelectValues: async (taskId, propertyId, optionIds) => {
      const prevTasks = getActivePlot().tasks

      // Optimistic update: build options array from property definitions
      const propDef = getActivePlot().currentPlot?.property_definitions?.find(pd => pd.id === propertyId)
      const optionMap = new Map(propDef?.options?.map(o => [o.id, o]) ?? [])
      const selectedOptions = optionIds.reduce<{ id: string; value: string; label: string; color?: string }[]>((acc, id) => {
        const o = optionMap.get(id)
        if (o) acc.push({ id: o.id, value: o.value, label: o.label, color: o.color })
        return acc
      }, [])

      const optimisticValue = optionIds.length > 0
        ? { value: 'multi' as const, options: selectedOptions }
        : undefined

      useActivePlotStore.setState({
        tasks: prevTasks.map(t =>
          t.id === taskId
            ? {
                ...t,
                properties: optimisticValue
                  ? { ...t.properties, [propertyId]: optimisticValue as never }
                  : Object.fromEntries(Object.entries(t.properties).filter(([k]) => k !== propertyId)),
              }
            : t
        ),
      })

      try {
        if (optionIds.length === 0) {
          await api.clearPropertyValue(taskId, propertyId)
        } else {
          await api.setMultiSelectValues(taskId, propertyId, optionIds)
        }
        return true
      } catch (err) {
        useActivePlotStore.setState({ tasks: prevTasks })
        toast.error(err instanceof ApiError ? err.message : 'Failed to update multi-select values')
        return false
      }
    },

    startAIPropertyFill: async (plotId, propertyId) => {
      set(s => ({ aiFillingProperties: new Set([...s.aiFillingProperties, propertyId]) }))
      try {
        const result = await api.fillPropertyWithAI(plotId, propertyId)

        // Optimistically update options if auto-created
        const { currentPlot } = getActivePlot()
        if (result.created_options?.length && currentPlot) {
          const newOptions = result.created_options.map(o => ({
            ...o,
            property_id: propertyId,
            is_default: false,
            meta: {},
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })) as SelectOption[]
          useActivePlotStore.setState({
            currentPlot: {
              ...currentPlot,
              property_definitions: (currentPlot.property_definitions || []).map(pd =>
                pd.id === propertyId
                  ? { ...pd, options: [...(pd.options || []), ...newOptions] }
                  : pd
              ),
            },
          })
        }

        // Re-fetch tasks from server to pick up committed property values.
        // This is more reliable than optimistic patching because the server
        // returns the canonical build_properties_dict format.
        const freshTasks = await api.getTasks(plotId)
        useActivePlotStore.setState({ tasks: freshTasks })

        if (result.total_filled > 0) {
          toast.success(`Filled ${result.total_filled} tasks`)
        } else {
          toast.info('All tasks already have values for this property')
        }
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Failed to fill property with AI')
      } finally {
        set(s => {
          const next = new Set(s.aiFillingProperties)
          next.delete(propertyId)
          return { aiFillingProperties: next }
        })
      }
    },
  })
)
