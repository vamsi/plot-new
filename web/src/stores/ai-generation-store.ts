// =============================================================================
// AI GENERATION STORE
// Manages AI plot chat state
// =============================================================================

import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import { useActivePlotStore } from './active-plot-store'
import type { AIPlotChatResponse } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

interface AIGenerationState {
  plotChatAI: (plotId: string, threadId: string, message: string, groupScope?: string) => Promise<AIPlotChatResponse | null>
  plotChatAIStream: (
    plotId: string,
    threadId: string,
    message: string,
    callbacks: {
      onDelta?: (text: string) => void
      onIntent?: (intent: string, confidence: number) => void
      onResponse?: (result: Record<string, unknown>) => void
    },
    groupScope?: string,
  ) => Promise<AIPlotChatResponse | null>
}

// =============================================================================
// STORE
// =============================================================================

export const useAIGenerationStore = create<AIGenerationState>()(
  () => ({
    plotChatAI: async (plotId: string, threadId: string, message: string, groupScope?: string) => {
      useActivePlotStore.getState().clearError()

      try {
        const result = await api.plotChatAI(plotId, threadId, message, groupScope)
        return result
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'AI plot chat failed'
        useActivePlotStore.setState({ error: msg })
        return null
      }
    },

    plotChatAIStream: async (plotId, threadId, message, callbacks, groupScope) => {
      useActivePlotStore.getState().clearError()

      try {
        const result = await api.plotChatAIStream(plotId, threadId, message, callbacks, groupScope)
        return result
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'AI plot chat failed'
        useActivePlotStore.setState({ error: msg })
        return null
      }
    },
  })
)
