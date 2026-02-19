// =============================================================================
// AI GENERATION STORE
// Manages AI plot generation, updates, and chat state
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import { useActivePlotStore } from './active-plot-store'
import { usePlotLibraryStore } from './plot-library-store'
import type {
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

interface AIGenerationState {
  aiGenerating: boolean
  aiProgress: AIProgress | null
  aiError: string | null
}

interface AIGenerationActions {
  generatePlotWithAI: (request: AIGeneratePlotRequest) => Promise<string | null>
  updatePlotWithAI: (plotId: string, instruction: string) => Promise<AIUpdatePlotResponse | null>
  plotChatAI: (plotId: string, threadId: string, message: string) => Promise<AIPlotChatResponse | null>
  clearAIState: () => void
}

// =============================================================================
// CONSTANTS
// =============================================================================

const initialAIProgress: AIProgress = {
  status: '',
  classification: undefined,
  phases: [],
  tasks: [],
  dependencies: [],
}

// =============================================================================
// STORE
// =============================================================================

export const useAIGenerationStore = create<AIGenerationState & AIGenerationActions>()(
  (set) => ({
    // Initial state
    aiGenerating: false,
    aiProgress: null,
    aiError: null,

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

              case 'complete': {
                const complete = event.data as AIGenerationComplete
                plotId = complete.plot_id
                set((state) => ({
                  aiGenerating: false,
                  aiProgress: state.aiProgress
                    ? { ...state.aiProgress, status: 'Complete' }
                    : { ...initialAIProgress, status: 'Complete' },
                }))
                break
              }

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
          usePlotLibraryStore.setState({ plots: result.items, plotsTotal: result.total })
        }

        return plotId
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'AI generation failed'
        set({ aiGenerating: false, aiError: message })
        return null
      }
    },

    updatePlotWithAI: async (plotId: string, instruction: string) => {
      const active = useActivePlotStore.getState()
      active.clearError()

      try {
        const result = await api.updatePlotAI(plotId, { instruction })

        // Refresh the current plot and tasks silently
        if (active.currentPlot?.id === plotId) {
          const [plot, tasks] = await Promise.all([
            api.getPlot(plotId),
            api.getTasks(plotId),
          ])
          const activeNow = useActivePlotStore.getState()
          activeNow.setCurrentPlot(plot)
          activeNow.setTasks(tasks)
        }

        return result
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'AI update failed'
        useActivePlotStore.setState({ error: message })
        return null
      }
    },

    plotChatAI: async (plotId: string, threadId: string, message: string) => {
      useActivePlotStore.getState().clearError()

      try {
        const result = await api.plotChatAI(plotId, threadId, message)

        // Refresh the current plot and tasks silently
        const active = useActivePlotStore.getState()
        if (active.currentPlot?.id === plotId) {
          const [plot, tasks] = await Promise.all([
            api.getPlot(plotId),
            api.getTasks(plotId),
          ])
          const activeNow = useActivePlotStore.getState()
          activeNow.setCurrentPlot(plot)
          activeNow.setTasks(tasks)
        }

        return result
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'AI plot chat failed'
        useActivePlotStore.setState({ error: message })
        return null
      }
    },

    clearAIState: () => set({
      aiGenerating: false,
      aiProgress: null,
      aiError: null,
    }),
  })
)
