import { create } from 'zustand'
import { api } from '@/lib/api'
import type { GenerationJob } from '@/types'

interface GenerationState {
  jobs: GenerationJob[]
  isLoading: boolean
  hasActiveJobs: boolean

  fetchJobs: () => Promise<void>
  cancelJob: (jobId: string) => Promise<boolean>
  retryJob: (jobId: string) => Promise<boolean>
  startPolling: () => void
  stopPolling: () => void
}

// Ref-counted polling: multiple components can call start/stop without conflict
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollRefCount = 0

function schedulePoll() {
  if (pollTimer) return
  const { hasActiveJobs } = useGenerationStore.getState()
  const delay = hasActiveJobs ? 5000 : 30000
  pollTimer = setTimeout(async () => {
    pollTimer = null
    await useGenerationStore.getState().fetchJobs()
    if (pollRefCount > 0) schedulePoll()
  }, delay)
}

export const useGenerationStore = create<GenerationState>()((set, get) => ({
  jobs: [],
  isLoading: false,
  hasActiveJobs: false,

  fetchJobs: async () => {
    try {
      const jobs = await api.getGenerationJobs()
      const hasActive = jobs.some(j => j.status === 'pending' || j.status === 'running')
      set({ jobs, isLoading: false, hasActiveJobs: hasActive })
    } catch {
      set({ isLoading: false })
    }
  },

  cancelJob: async (jobId: string) => {
    const prevJobs = get().jobs
    try {
      set(s => ({
        jobs: s.jobs.map(j =>
          j.id === jobId ? { ...j, cancel_requested: true } : j
        ),
      }))
      await api.cancelGenerationJob(jobId)
      setTimeout(() => get().fetchJobs(), 2000)
      return true
    } catch {
      // Revert optimistic update on failure
      set({ jobs: prevJobs })
      return false
    }
  },

  retryJob: async (jobId: string) => {
    try {
      await api.retryGenerationJob(jobId)
      setTimeout(() => get().fetchJobs(), 1000)
      return true
    } catch {
      return false
    }
  },

  startPolling: () => {
    pollRefCount++
    if (pollRefCount === 1) {
      // First subscriber — kick off initial fetch + polling loop
      get().fetchJobs()
      schedulePoll()
    }
  },

  stopPolling: () => {
    pollRefCount = Math.max(0, pollRefCount - 1)
    if (pollRefCount === 0 && pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
  },
}))
