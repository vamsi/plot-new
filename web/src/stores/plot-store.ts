// =============================================================================
// PLOT STORE
// Manages plots and tasks
// =============================================================================

import { create } from 'zustand'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import type {
  Plot,
  Task,
  LayoutType,
  PlotCollaborator,
  PropertyDefinition,
  SelectOption,
  AIProgress,
  AIGeneratePlotRequest,
  AIUpdatePlotResponse,
  AIPlotChatResponse,
  AISSEEventType,
  AIClassification,
  AIPhase,
  AITask,
  AIDependency,
  AIGenerationComplete,
} from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface PlotState {
  // List of plots
  plots: Plot[]
  plotsTotal: number
  plotsLoading: boolean
  plotsError: string | null

  // Favorites
  favorites: Plot[]
  favoritesLoading: boolean

  // Recent plots
  recentPlots: Plot[]
  recentPlotsLoading: boolean

  // Shared with me
  sharedPlots: Plot[]
  sharedPlotsLoading: boolean

  // Collaborators for current plot
  collaborators: PlotCollaborator[]
  collaboratorsLoading: boolean

  // Current plot being viewed
  currentPlot: Plot | null
  tasks: Task[]
  isLoading: boolean
  error: string | null

  // View settings
  currentView: LayoutType
  showInsights: boolean

  // AI generation state
  aiGenerating: boolean
  aiProgress: AIProgress | null
  aiError: string | null
}

interface PlotActions {
  // Plot list operations
  fetchPlots: (options?: { limit?: number; lifecycle?: string }) => Promise<void>
  loadMorePlots: (options?: { lifecycle?: string }) => Promise<void>
  createPlot: (data: CreatePlotInput) => Promise<Plot | null>
  generatePlot: (goal: string, budget?: number) => Promise<Plot | null>
  deletePlot: (plotId: string) => Promise<boolean>
  duplicatePlot: (plotId: string, newName?: string) => Promise<Plot | null>

  // Lifecycle operations
  completePlot: (plotId: string) => Promise<boolean>
  archivePlot: (plotId: string) => Promise<boolean>
  activatePlot: (plotId: string) => Promise<boolean>

  // Favorites
  fetchFavorites: () => Promise<void>
  toggleFavorite: (plotId: string) => Promise<boolean>

  // Recent plots
  fetchRecentPlots: () => Promise<void>

  // Shared with me
  fetchSharedPlots: () => Promise<void>

  // Collaborators
  fetchCollaborators: (plotId: string) => Promise<void>
  addCollaborator: (plotId: string, email: string, role?: string) => Promise<PlotCollaborator | null>
  updateCollaborator: (plotId: string, collaboratorId: string, role: string) => Promise<boolean>
  removeCollaborator: (plotId: string, collaboratorId: string) => Promise<boolean>

  // Phase operations
  createPhase: (plotId: string, data: { name: string; slug: string; order?: number; color?: string; description?: string }) => Promise<boolean>
  updatePhase: (phaseId: string, data: { name?: string; color?: string; description?: string; order?: number }) => Promise<boolean>
  deletePhase: (phaseId: string) => Promise<boolean>
  reorderPhases: (plotId: string, items: { id: string; order: number }[]) => Promise<boolean>

  // Property operations
  createProperty: (plotId: string, data: { name: string; slug: string; property_type: string; options?: Array<{ value: string; label: string; color?: string; order?: number }> }) => Promise<PropertyDefinition | null>
  updateProperty: (propertyId: string, data: { name?: string; icon?: string; color?: string }) => Promise<boolean>
  deleteProperty: (propertyId: string) => Promise<boolean>
  createOption: (propertyId: string, data: { value: string; label: string; color?: string; order?: number }) => Promise<SelectOption | null>
  updateOption: (optionId: string, data: { label?: string; color?: string; value?: string }) => Promise<boolean>
  deleteOption: (optionId: string) => Promise<boolean>
  setPropertyValue: (taskId: string, propertyId: string, data: { value_option_id?: string; value_text?: string; value_number?: number; value_date?: string; value_bool?: boolean }) => Promise<boolean>
  setMultiSelectValues: (taskId: string, propertyId: string, optionIds: string[]) => Promise<boolean>

  // Current plot operations
  fetchPlot: (plotId: string) => Promise<void>
  updatePlot: (plotId: string, data: Partial<CreatePlotInput>) => Promise<Plot | null>
  setCurrentPlot: (plot: Plot | null) => void
  clearCurrentPlot: () => void

  // Task operations
  createTask: (plotId: string, data: CreateTaskInput) => Promise<Task | null>
  deleteTask: (taskId: string) => Promise<boolean>
  setTasks: (tasks: Task[]) => void
  updateTask: (taskId: string, updates: Partial<Task>) => void
  addTask: (task: Task) => void
  removeTask: (taskId: string) => void

  // View settings
  setCurrentView: (view: LayoutType) => void
  toggleInsights: () => void

  // Clear errors
  clearError: () => void
  clearPlotsError: () => void

  // AI operations
  generatePlotWithAI: (
    request: AIGeneratePlotRequest
  ) => Promise<string | null>
  updatePlotWithAI: (
    plotId: string,
    instruction: string
  ) => Promise<AIUpdatePlotResponse | null>
  plotChatAI: (
    plotId: string,
    threadId: string,
    message: string
  ) => Promise<AIPlotChatResponse | null>
  clearAIState: () => void
}

interface CreateTaskInput {
  title: string
  description?: string
  phase_id?: string
  priority?: Task['priority']
  status?: Task['status']
  due_date?: string
  budget?: number
}

interface CreatePlotInput {
  name: string
  description?: string
  goal?: string
  total_budget?: number
  currency?: string
  start_date?: string
  end_date?: string
  is_public?: boolean
  is_template?: boolean
  tags?: string[]
  settings?: Record<string, unknown>
  overview_blob?: Record<string, unknown>
  overview_text?: string
  overview_html?: string
}

// =============================================================================
// STORE
// =============================================================================

const initialAIProgress: AIProgress = {
  status: '',
  classification: undefined,
  phases: [],
  tasks: [],
  dependencies: [],
}

export const usePlotStore = create<PlotState & PlotActions>()((set, get) => ({
  // Initial state
  plots: [],
  plotsTotal: 0,
  plotsLoading: false,
  plotsError: null,

  favorites: [],
  favoritesLoading: false,

  recentPlots: [],
  recentPlotsLoading: false,

  sharedPlots: [],
  sharedPlotsLoading: false,

  collaborators: [],
  collaboratorsLoading: false,

  currentPlot: null,
  tasks: [],
  isLoading: false,
  error: null,

  currentView: 'board',
  showInsights: false,

  aiGenerating: false,
  aiProgress: null,
  aiError: null,

  // ---------------------------------------------------------------------------
  // Plot List Operations
  // ---------------------------------------------------------------------------

  fetchPlots: async (options?: { limit?: number; lifecycle?: string }) => {
    set({ plotsLoading: true, plotsError: null })

    try {
      const result = await api.getPlots({
        is_template: false,
        limit: options?.limit,
        lifecycle: options?.lifecycle,
      })
      set({ plots: result.items, plotsTotal: result.total, plotsLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plots'
      set({ plotsError: message, plotsLoading: false })
    }
  },

  loadMorePlots: async (options?: { lifecycle?: string }) => {
    const { plots } = get()
    try {
      const result = await api.getPlots({
        is_template: false,
        lifecycle: options?.lifecycle,
        offset: plots.length,
      })
      set({ plots: [...plots, ...result.items], plotsTotal: result.total })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load more plots'
      set({ plotsError: message })
    }
  },

  createPlot: async (data: CreatePlotInput) => {
    set({ isLoading: true, error: null })

    try {
      const plot = await api.createPlot(data)
      set((state) => ({
        plots: [plot, ...state.plots],
        isLoading: false,
      }))
      return plot
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to create plot'
      set({ error: message, isLoading: false })
      return null
    }
  },

  generatePlot: async (goal: string, budget?: number) => {
    set({ isLoading: true, error: null })

    try {
      const plot = await api.generatePlot({ goal, budget })
      set((state) => ({
        plots: [plot, ...state.plots],
        isLoading: false,
      }))
      return plot
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to generate plot'
      set({ error: message, isLoading: false })
      return null
    }
  },

  deletePlot: async (plotId: string) => {
    set({ isLoading: true, error: null })

    try {
      await api.deletePlot(plotId)
      set((state) => ({
        plots: state.plots.filter((p) => p.id !== plotId),
        currentPlot: state.currentPlot?.id === plotId ? null : state.currentPlot,
        isLoading: false,
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to delete plot'
      set({ error: message, isLoading: false })
      return false
    }
  },

  duplicatePlot: async (plotId: string, newName?: string) => {
    set({ isLoading: true, error: null })

    try {
      const plot = await api.duplicatePlot(plotId, newName)
      set((state) => ({
        plots: [plot, ...state.plots],
        isLoading: false,
      }))
      return plot
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to duplicate plot'
      set({ error: message, isLoading: false })
      return null
    }
  },

  // ---------------------------------------------------------------------------
  // Lifecycle Operations
  // ---------------------------------------------------------------------------

  completePlot: async (plotId: string) => {
    try {
      await api.completePlot(plotId)
      set((state) => ({
        plots: state.plots.filter((p) => p.id !== plotId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to complete plot'
      set({ plotsError: message })
      return false
    }
  },

  archivePlot: async (plotId: string) => {
    try {
      await api.archivePlot(plotId)
      set((state) => ({
        plots: state.plots.filter((p) => p.id !== plotId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to archive plot'
      set({ plotsError: message })
      return false
    }
  },

  activatePlot: async (plotId: string) => {
    try {
      await api.activatePlot(plotId)
      set((state) => ({
        plots: state.plots.filter((p) => p.id !== plotId),
      }))
      return true
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to activate plot'
      set({ plotsError: message })
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Favorites
  // ---------------------------------------------------------------------------

  fetchFavorites: async () => {
    set({ favoritesLoading: true })
    try {
      const result = await api.getPlots({ is_favorite: true })
      set({ favorites: result.items, favoritesLoading: false })
    } catch {
      set({ favoritesLoading: false })
    }
  },

  toggleFavorite: async (plotId: string) => {
    // Optimistic update
    const { plots, favorites, currentPlot } = get()
    const plot = plots.find((p) => p.id === plotId) || currentPlot
    if (!plot) return false

    const newValue = !plot.is_favorite
    const updater = (p: Plot) => p.id === plotId ? { ...p, is_favorite: newValue } : p

    set({
      plots: plots.map(updater),
      currentPlot: currentPlot?.id === plotId ? { ...currentPlot, is_favorite: newValue } : currentPlot,
      favorites: newValue
        ? [...favorites, { ...plot, is_favorite: true }]
        : favorites.filter((f) => f.id !== plotId),
    })

    try {
      await api.toggleFavorite(plotId)
      return true
    } catch (err) {
      // Revert on failure
      const revert = (p: Plot) => p.id === plotId ? { ...p, is_favorite: !newValue } : p
      set({
        plots: get().plots.map(revert),
        currentPlot: get().currentPlot?.id === plotId
          ? { ...get().currentPlot!, is_favorite: !newValue }
          : get().currentPlot,
        favorites: !newValue
          ? [...get().favorites, { ...plot, is_favorite: true }]
          : get().favorites.filter((f) => f.id !== plotId),
      })
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Recent Plots
  // ---------------------------------------------------------------------------

  fetchRecentPlots: async () => {
    set({ recentPlotsLoading: true })
    try {
      const result = await api.getPlots({ limit: 25 })
      set({ recentPlots: result.items, recentPlotsLoading: false })
    } catch {
      set({ recentPlotsLoading: false })
    }
  },

  // ---------------------------------------------------------------------------
  // Shared with me
  // ---------------------------------------------------------------------------

  fetchSharedPlots: async () => {
    set({ sharedPlotsLoading: true })
    try {
      const result = await api.getSharedPlots()
      set({ sharedPlots: result.items, sharedPlotsLoading: false })
    } catch {
      set({ sharedPlotsLoading: false })
    }
  },

  // ---------------------------------------------------------------------------
  // Collaborators
  // ---------------------------------------------------------------------------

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

  // ---------------------------------------------------------------------------
  // Phase Operations
  // ---------------------------------------------------------------------------

  createPhase: async (plotId, data) => {
    try {
      await api.createPhase(plotId, data)
      const [plot, tasks] = await Promise.all([api.getPlot(plotId), api.getTasks(plotId)])
      set({ currentPlot: plot, tasks })
      return true
    } catch {
      return false
    }
  },

  updatePhase: async (phaseId, data) => {
    try {
      await api.updatePhase(phaseId, data)
      const plotId = get().currentPlot?.id
      if (plotId) {
        const [plot, tasks] = await Promise.all([api.getPlot(plotId), api.getTasks(plotId)])
        set({ currentPlot: plot, tasks })
      }
      return true
    } catch {
      return false
    }
  },

  deletePhase: async (phaseId) => {
    try {
      await api.deletePhase(phaseId)
      const plotId = get().currentPlot?.id
      if (plotId) {
        const [plot, tasks] = await Promise.all([api.getPlot(plotId), api.getTasks(plotId)])
        set({ currentPlot: plot, tasks })
      }
      return true
    } catch {
      return false
    }
  },

  reorderPhases: async (plotId, items) => {
    try {
      await api.reorderPhases(plotId, items)
      const [plot, tasks] = await Promise.all([api.getPlot(plotId), api.getTasks(plotId)])
      set({ currentPlot: plot, tasks })
      return true
    } catch {
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Property Operations
  // ---------------------------------------------------------------------------

  createProperty: async (plotId, data) => {
    try {
      const prop = await api.createProperty(plotId, data)
      // Optimistic: add to currentPlot.property_definitions
      const { currentPlot } = get()
      if (currentPlot) {
        set({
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
    const { currentPlot } = get()
    const prevDefs = currentPlot?.property_definitions || []

    // Optimistic: patch the definition in place
    if (currentPlot) {
      set({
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
      if (currentPlot) set({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
      toast.error(err instanceof ApiError ? err.message : 'Failed to update property')
      return false
    }
  },

  deleteProperty: async (propertyId) => {
    const { currentPlot } = get()
    const prevDefs = currentPlot?.property_definitions || []

    // Optimistic: remove from array
    if (currentPlot) {
      set({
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
      if (currentPlot) set({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete property')
      return false
    }
  },

  createOption: async (propertyId, data) => {
    try {
      const option = await api.createOption(propertyId, data)
      // Optimistic: add option to the matching property definition
      const { currentPlot } = get()
      if (currentPlot) {
        set({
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
    const { currentPlot } = get()
    const prevDefs = currentPlot?.property_definitions || []

    // Optimistic: patch the option in place
    if (currentPlot) {
      set({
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
      if (currentPlot) set({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
      toast.error(err instanceof ApiError ? err.message : 'Failed to update option')
      return false
    }
  },

  deleteOption: async (optionId) => {
    const { currentPlot } = get()
    const prevDefs = currentPlot?.property_definitions || []

    // Optimistic: remove option from all property definitions
    if (currentPlot) {
      set({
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
      if (currentPlot) set({ currentPlot: { ...currentPlot, property_definitions: prevDefs } })
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete option')
      return false
    }
  },

  setPropertyValue: async (taskId, propertyId, data) => {
    // Save previous state for rollback
    const prevTasks = get().tasks

    // Optimistic update: apply value locally
    const optimisticValue: Record<string, unknown> = { value: true }
    if (data.value_text !== undefined) { optimisticValue.text = data.value_text; optimisticValue.value = data.value_text }
    if (data.value_number !== undefined) { optimisticValue.number = data.value_number; optimisticValue.value = data.value_number }
    if (data.value_date !== undefined) { optimisticValue.date = data.value_date; optimisticValue.value = data.value_date }
    if (data.value_bool !== undefined) { optimisticValue.bool = data.value_bool; optimisticValue.value = data.value_bool }
    if (data.value_option_id !== undefined) {
      // Find the option from property definitions for display
      const propDef = get().currentPlot?.property_definitions?.find(pd => pd.id === propertyId)
      const opt = propDef?.options?.find(o => o.id === data.value_option_id)
      if (opt) {
        optimisticValue.option = { id: opt.id, value: opt.value, label: opt.label, color: opt.color }
        optimisticValue.value = opt.value
      }
    }

    set({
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
      set({ tasks: prevTasks })
      toast.error(err instanceof ApiError ? err.message : 'Failed to update property value')
      return false
    }
  },

  setMultiSelectValues: async (taskId, propertyId, optionIds) => {
    const prevTasks = get().tasks

    // Optimistic update: build options array from property definitions
    const propDef = get().currentPlot?.property_definitions?.find(pd => pd.id === propertyId)
    const selectedOptions = optionIds
      .map(id => propDef?.options?.find(o => o.id === id))
      .filter(Boolean)
      .map(o => ({ id: o!.id, value: o!.value, label: o!.label, color: o!.color }))

    const optimisticValue = optionIds.length > 0
      ? { value: 'multi' as const, options: selectedOptions }
      : undefined

    set({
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
      set({ tasks: prevTasks })
      toast.error(err instanceof ApiError ? err.message : 'Failed to update multi-select values')
      return false
    }
  },

  // ---------------------------------------------------------------------------
  // Current Plot Operations
  // ---------------------------------------------------------------------------

  fetchPlot: async (plotId: string) => {
    set({ isLoading: true, error: null })

    try {
      // Fetch plot and tasks in parallel
      const [plot, tasks] = await Promise.all([
        api.getPlot(plotId),
        api.getTasks(plotId),
      ])
      set({ currentPlot: plot, tasks, isLoading: false })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load plot'
      set({ error: message, isLoading: false, currentPlot: null, tasks: [] })
    }
  },

  updatePlot: async (plotId: string, data: Partial<CreatePlotInput>) => {
    set({ isLoading: true, error: null })

    try {
      const plot = await api.updatePlot(plotId, data)
      set((state) => ({
        currentPlot: plot,
        plots: state.plots.map((p) => (p.id === plotId ? plot : p)),
        isLoading: false,
      }))
      return plot
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to update plot'
      set({ error: message, isLoading: false })
      return null
    }
  },

  setCurrentPlot: (plot) => set({ currentPlot: plot }),

  clearCurrentPlot: () => set({ currentPlot: null, tasks: [], error: null }),

  // ---------------------------------------------------------------------------
  // Task Operations
  // ---------------------------------------------------------------------------

  createTask: async (plotId: string, data: CreateTaskInput) => {
    try {
      const task = await api.createTask(plotId, data)
      set((state) => ({ tasks: [...state.tasks, task] }))
      // Refresh plot to update total_tasks counter
      const plot = await api.getPlot(plotId)
      set({ currentPlot: plot })
      return task
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to create task'
      set({ error: message })
      return null
    }
  },

  deleteTask: async (taskId: string) => {
    const { tasks, currentPlot } = get()
    const removedTask = tasks.find((t) => t.id === taskId)

    // Optimistic removal
    set({ tasks: tasks.filter((t) => t.id !== taskId) })

    try {
      await api.deleteTask(taskId)
      // Refresh plot to update total_tasks counter
      if (currentPlot) {
        const plot = await api.getPlot(currentPlot.id)
        set({ currentPlot: plot })
      }
      return true
    } catch {
      // Revert on failure — don't set store error (that would 404 the plot page)
      if (removedTask) {
        set((state) => ({ tasks: [...state.tasks, removedTask] }))
      }
      return false
    }
  },

  setTasks: (tasks) => set({ tasks }),

  updateTask: (taskId, updates) =>
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
    })),

  addTask: (task) =>
    set((state) => ({
      tasks: [...state.tasks, task],
    })),

  removeTask: (taskId) =>
    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== taskId),
    })),

  // ---------------------------------------------------------------------------
  // View Settings
  // ---------------------------------------------------------------------------

  setCurrentView: (currentView) => set({ currentView }),

  toggleInsights: () => set((state) => ({ showInsights: !state.showInsights })),

  // ---------------------------------------------------------------------------
  // Error Handling
  // ---------------------------------------------------------------------------

  clearError: () => set({ error: null }),

  clearPlotsError: () => set({ plotsError: null }),

  // ---------------------------------------------------------------------------
  // AI Operations
  // ---------------------------------------------------------------------------

  generatePlotWithAI: async (request: AIGeneratePlotRequest) => {
    set({
      aiGenerating: true,
      aiProgress: { ...initialAIProgress },
      aiError: null,
    })

    let plotId: string | null = null

    try {
      await api.generatePlotAI(
        { ...request, stream: true },
        (event) => {
          const eventType = event.type as AISSEEventType

          switch (eventType) {
            case 'plot_created':
              // Plot stub created — capture plotId early
              plotId = (event.data as { plot_id: string })?.plot_id || plotId
              break

            case 'status':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, status: event.message || '' }
                  : { ...initialAIProgress, status: event.message || '' },
              }))
              break

            case 'classification':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, classification: event.data as AIClassification }
                  : { ...initialAIProgress, classification: event.data as AIClassification },
              }))
              break

            case 'phase':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      phases: [...state.aiProgress.phases, event.data as AIPhase],
                    }
                  : { ...initialAIProgress, phases: [event.data as AIPhase] },
              }))
              break

            case 'task':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      tasks: [...state.aiProgress.tasks, event.data as AITask],
                    }
                  : { ...initialAIProgress, tasks: [event.data as AITask] },
              }))
              break

            case 'dependency':
              set((state) => ({
                aiProgress: state.aiProgress
                  ? {
                      ...state.aiProgress,
                      dependencies: [...state.aiProgress.dependencies, event.data as AIDependency],
                    }
                  : { ...initialAIProgress, dependencies: [event.data as AIDependency] },
              }))
              break

            case 'complete':
              const complete = event.data as AIGenerationComplete
              plotId = complete.plot_id
              set((state) => ({
                aiGenerating: false,
                aiProgress: state.aiProgress
                  ? { ...state.aiProgress, status: 'Complete' }
                  : { ...initialAIProgress, status: 'Complete' },
              }))
              break

            case 'error':
              set({
                aiGenerating: false,
                aiError: event.message || 'Generation failed',
              })
              break
          }
        }
      )

      // Refresh plots list after generation
      if (plotId) {
        const result = await api.getPlots({ is_template: false })
        set({ plots: result.items, plotsTotal: result.total })
      }

      return plotId
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI generation failed'
      set({ aiGenerating: false, aiError: message })
      return null
    }
  },

  updatePlotWithAI: async (plotId: string, instruction: string) => {
    // Note: Don't set isLoading here - the AgentSidecar handles its own loading state
    // Setting isLoading would trigger the full-page "Loading plot..." spinner
    set({ error: null })

    try {
      const result = await api.updatePlotAI(plotId, { instruction })

      // Refresh the current plot and tasks silently
      const { currentPlot } = get()
      if (currentPlot?.id === plotId) {
        const [plot, tasks] = await Promise.all([
          api.getPlot(plotId),
          api.getTasks(plotId),
        ])
        set({ currentPlot: plot, tasks })
      }

      return result
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI update failed'
      set({ error: message })
      return null
    }
  },

  plotChatAI: async (plotId: string, threadId: string, message: string) => {
    set({ error: null })

    try {
      const result = await api.plotChatAI(plotId, threadId, message)

      // Refresh the current plot and tasks silently
      const { currentPlot } = get()
      if (currentPlot?.id === plotId) {
        const [plot, tasks] = await Promise.all([
          api.getPlot(plotId),
          api.getTasks(plotId),
        ])
        set({ currentPlot: plot, tasks })
      }

      return result
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'AI plot chat failed'
      set({ error: message })
      return null
    }
  },

  clearAIState: () => set({
    aiGenerating: false,
    aiProgress: null,
    aiError: null,
  }),
}))
