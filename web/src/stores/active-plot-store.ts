// =============================================================================
// ACTIVE PLOT STORE
// Manages the currently-viewed plot, its tasks, and view settings
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { Plot, Task, LayoutType } from '@/types'
import { usePlotLibraryStore } from './plot-library-store'

// =============================================================================
// TYPES
// =============================================================================

export interface CreatePlotInput {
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

export interface CreateTaskInput {
  title: string
  description?: string
  phase_id?: string
  priority?: Task['priority']
  status?: Task['status']
  due_date?: string
  budget?: number
}

interface ActivePlotState {
  currentPlot: Plot | null
  tasks: Task[]
  isLoading: boolean
  error: string | null
  currentView: LayoutType
  showInsights: boolean
}

interface ActivePlotActions {
  fetchPlot: (plotId: string) => Promise<void>
  updatePlot: (plotId: string, data: Partial<CreatePlotInput>) => Promise<Plot | null>
  setCurrentPlot: (plot: Plot | null) => void
  clearCurrentPlot: () => void
  createTask: (plotId: string, data: CreateTaskInput) => Promise<Task | null>
  deleteTask: (taskId: string) => Promise<boolean>
  setTasks: (tasks: Task[]) => void
  updateTask: (taskId: string, updates: Partial<Task>) => void
  addTask: (task: Task) => void
  removeTask: (taskId: string) => void
  setCurrentView: (view: LayoutType) => void
  toggleInsights: () => void
  clearError: () => void
}

// =============================================================================
// STORE
// =============================================================================

export const useActivePlotStore = create<ActivePlotState & ActivePlotActions>()(
  (set, get) => ({
    // Initial state
    currentPlot: null,
    tasks: [],
    isLoading: false,
    error: null,
    currentView: 'board',
    showInsights: false,

    // -------------------------------------------------------------------------
    // Plot Operations
    // -------------------------------------------------------------------------

    fetchPlot: async (plotId: string) => {
      set({ isLoading: true, error: null })

      try {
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
        set({ currentPlot: plot, isLoading: false })
        // Sync library store's plots list
        const lib = usePlotLibraryStore.getState()
        usePlotLibraryStore.setState({
          plots: lib.plots.map((p) => (p.id === plotId ? plot : p)),
        })
        return plot
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to update plot'
        set({ error: message, isLoading: false })
        return null
      }
    },

    setCurrentPlot: (plot) => set({ currentPlot: plot }),

    clearCurrentPlot: () => set({ currentPlot: null, tasks: [], error: null }),

    // -------------------------------------------------------------------------
    // Task Operations
    // -------------------------------------------------------------------------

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
        // Revert on failure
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

    // -------------------------------------------------------------------------
    // View Settings
    // -------------------------------------------------------------------------

    setCurrentView: (currentView) => set({ currentView }),

    toggleInsights: () => set((state) => ({ showInsights: !state.showInsights })),

    clearError: () => set({ error: null }),
  })
)
