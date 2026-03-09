// =============================================================================
// RUN STORE — Zustand store for agentic run state
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { PlotRun, PlotRunDetail, RunSSEEvent, CreateRunOpts } from '@/types'

// Track active stream abort controller per store instance
let _activeStreamController: AbortController | null = null

interface RunState {
  currentRun: PlotRunDetail | null
  runs: PlotRun[]
  isLoading: boolean
  isStreaming: boolean
  error: string | null

  // Actions
  createRun: (plotId: string, opts?: CreateRunOpts) => Promise<PlotRunDetail | null>
  fetchRun: (runId: string) => Promise<void>
  fetchRuns: (plotId: string) => Promise<void>
  startRun: (runId: string) => Promise<void>
  cancelRun: (runId: string) => Promise<void>
  resumeRun: (runId: string) => Promise<void>
  approveStep: (stepId: string) => Promise<void>
  rejectStep: (stepId: string, feedback: string) => Promise<void>
  retryStep: (stepId: string) => Promise<void>
  approveAll: (runId: string) => Promise<void>
  toggleAutoApprove: (runId: string) => Promise<void>
  connectStream: (runId: string) => void
  clearRun: () => void
  clearError: () => void
}

export const useRunStore = create<RunState>((set, get) => ({
  currentRun: null,
  runs: [],
  isLoading: false,
  isStreaming: false,
  error: null,

  createRun: async (plotId, opts) => {
    set({ isLoading: true, error: null })
    try {
      const run = await api.createRun(plotId, opts)
      set({ currentRun: run, isLoading: false })
      return run
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to create run'
      set({ error: msg, isLoading: false })
      return null
    }
  },

  fetchRun: async (runId) => {
    set({ isLoading: true, error: null })
    try {
      const run = await api.getRun(runId)
      set({ currentRun: run, isLoading: false })
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to fetch run'
      set({ error: msg, isLoading: false })
    }
  },

  fetchRuns: async (plotId) => {
    try {
      const runs = await api.listRuns(plotId)
      set({ runs })
    } catch {
      // Silently fail — non-critical
    }
  },

  startRun: async (runId) => {
    set({ error: null })
    try {
      await api.startRun(runId)
      // Refresh run state
      const run = await api.getRun(runId)
      set({ currentRun: run })
      // Auto-connect SSE
      get().connectStream(runId)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to start run'
      set({ error: msg })
    }
  },

  cancelRun: async (runId) => {
    try {
      await api.cancelRun(runId)
      const run = await api.getRun(runId)
      set({ currentRun: run })
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to cancel run'
      set({ error: msg })
    }
  },

  resumeRun: async (runId) => {
    try {
      await api.resumeRun(runId)
      const run = await api.getRun(runId)
      set({ currentRun: run })
      get().connectStream(runId)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to resume run'
      set({ error: msg })
    }
  },

  approveStep: async (stepId) => {
    try {
      await api.approveStep(stepId)
      // Refresh current run
      const { currentRun } = get()
      if (currentRun) {
        const run = await api.getRun(currentRun.id)
        set({ currentRun: run })
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to approve step'
      set({ error: msg })
    }
  },

  rejectStep: async (stepId, feedback) => {
    try {
      await api.rejectStep(stepId, feedback)
      const { currentRun } = get()
      if (currentRun) {
        const run = await api.getRun(currentRun.id)
        set({ currentRun: run })
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to reject step'
      set({ error: msg })
    }
  },

  retryStep: async (stepId) => {
    try {
      await api.retryStep(stepId)
      const { currentRun } = get()
      if (currentRun) {
        const run = await api.getRun(currentRun.id)
        set({ currentRun: run })
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to retry step'
      set({ error: msg })
    }
  },

  approveAll: async (runId) => {
    try {
      await api.approveAllSteps(runId)
      const run = await api.getRun(runId)
      set({ currentRun: run })
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to approve all'
      set({ error: msg })
    }
  },

  toggleAutoApprove: async (runId) => {
    try {
      const run = await api.toggleAutoApprove(runId)
      set({ currentRun: run })
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to toggle auto-approve'
      set({ error: msg })
    }
  },

  connectStream: (runId) => {
    // Abort previous stream if any
    if (_activeStreamController) {
      _activeStreamController.abort()
      _activeStreamController = null
    }

    const controller = new AbortController()
    _activeStreamController = controller

    set({ isStreaming: true })
    api.streamRun(runId, (event: RunSSEEvent) => {
      if (controller.signal.aborted) return

      // Update step statuses based on SSE events
      if (event.type === 'step_completed' || event.type === 'step_failed' || event.type === 'step_started') {
        // Re-fetch full run state on meaningful events
        api.getRun(runId).then(run => {
          if (!controller.signal.aborted) set({ currentRun: run })
        }).catch(() => {})
      }

      if (event.type === 'run_completed' || event.type === 'run_cancelled' || event.type === 'run_paused') {
        api.getRun(runId).then(run => {
          if (!controller.signal.aborted) set({ currentRun: run, isStreaming: false })
        }).catch(() => {
          if (!controller.signal.aborted) set({ isStreaming: false })
        })
      }

      if (event.type === 'error') {
        set({ error: (event.data?.message as string) || 'Run error', isStreaming: false })
      }
    }).catch(() => {
      if (!controller.signal.aborted) set({ isStreaming: false })
    })
  },

  clearRun: () => {
    if (_activeStreamController) {
      _activeStreamController.abort()
      _activeStreamController = null
    }
    set({ currentRun: null, isStreaming: false, error: null })
  },
  clearError: () => set({ error: null }),
}))
