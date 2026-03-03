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
  icon?: string
  goal?: string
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
  priority?: Task['priority']
  status?: Task['status']
  start_date?: string
  due_date?: string
}

interface ActivePlotState {
  currentPlot: Plot | null
  tasks: Task[]
  trashedTasks: Task[]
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
  fetchTrashedTasks: (plotId: string) => Promise<void>
  trashTask: (taskId: string) => Promise<boolean>
  restoreTask: (taskId: string) => Promise<boolean>
  permanentlyDeleteTask: (taskId: string) => Promise<boolean>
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
    trashedTasks: [],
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

    clearCurrentPlot: () => set({ currentPlot: null, tasks: [], trashedTasks: [], error: null }),

    // -------------------------------------------------------------------------
    // Task Operations
    // -------------------------------------------------------------------------

    createTask: async (plotId: string, data: CreateTaskInput) => {
      try {
        const task = await api.createTask(plotId, data)
        set((state) => ({ tasks: [...state.tasks, task] }))
        // Refresh plot to update total_tasks counter (parallel with UI update)
        api.getPlot(plotId).then(plot => set({ currentPlot: plot })).catch(() => {})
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
        // Refresh plot to update total_tasks counter (non-blocking)
        if (currentPlot) {
          api.getPlot(currentPlot.id).then(plot => set({ currentPlot: plot })).catch(() => {})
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
    // Trash Operations
    // -------------------------------------------------------------------------

    fetchTrashedTasks: async (plotId: string) => {
      try {
        const trashed = await api.getTrashedTasks(plotId)
        set({ trashedTasks: trashed })
      } catch {
        // Silently fail — trash is non-critical
      }
    },

    trashTask: async (taskId: string) => {
      const { tasks, currentPlot } = get()
      const task = tasks.find((t) => t.id === taskId)

      // Optimistic: move from tasks → trashedTasks
      set((state) => ({
        tasks: state.tasks.filter((t) => t.id !== taskId),
        trashedTasks: task
          ? [{ ...task, trashed_at: new Date().toISOString() }, ...state.trashedTasks]
          : state.trashedTasks,
      }))

      try {
        await api.trashTask(taskId)
        // Refresh plot to update counters (non-blocking)
        if (currentPlot) {
          api.getPlot(currentPlot.id).then(plot => set({ currentPlot: plot })).catch(() => {})
        }
        return true
      } catch {
        // Revert on failure
        if (task) {
          set((state) => ({
            tasks: [...state.tasks, task],
            trashedTasks: state.trashedTasks.filter((t) => t.id !== taskId),
          }))
        }
        return false
      }
    },

    restoreTask: async (taskId: string) => {
      try {
        const restored = await api.restoreTask(taskId)
        set((state) => ({
          tasks: [...state.tasks, restored],
          trashedTasks: state.trashedTasks.filter((t) => t.id !== taskId),
        }))
        // Refresh plot to update counters (non-blocking)
        const { currentPlot } = get()
        if (currentPlot) {
          api.getPlot(currentPlot.id).then(plot => set({ currentPlot: plot })).catch(() => {})
        }
        return true
      } catch {
        return false
      }
    },

    permanentlyDeleteTask: async (taskId: string) => {
      try {
        await api.deleteTask(taskId)
        set((state) => ({
          trashedTasks: state.trashedTasks.filter((t) => t.id !== taskId),
        }))
        return true
      } catch {
        return false
      }
    },

    // -------------------------------------------------------------------------
    // View Settings
    // -------------------------------------------------------------------------

    setCurrentView: (currentView) => set({ currentView }),

    toggleInsights: () => set((state) => ({ showInsights: !state.showInsights })),

    clearError: () => set({ error: null }),
  })
)
