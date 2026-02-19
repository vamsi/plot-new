// =============================================================================
// USE AI GENERATION HOOK
// Hook for consuming SSE events during AI plot generation
// =============================================================================

import { useState, useCallback, useRef } from 'react'
import { api } from '@/lib/api'
import type {
  AIGeneratePlotRequest,
  AISSEEventType,
  AIClassification,
  AIPhase,
  AITask,
  AIDependency,
  AIGenerationComplete,
  AIProgress,
} from '@/types'

interface UseAIGenerationOptions {
  onClassification?: (classification: AIClassification) => void
  onPhase?: (phase: AIPhase) => void
  onTask?: (task: AITask) => void
  onDependency?: (dependency: AIDependency) => void
  onComplete?: (result: AIGenerationComplete) => void
  onError?: (error: string) => void
  onStatus?: (message: string) => void
}

interface UseAIGenerationReturn {
  generate: (request: AIGeneratePlotRequest) => Promise<void>
  isGenerating: boolean
  progress: AIProgress
  error: string | null
  reset: () => void
}

const initialProgress: AIProgress = {
  status: '',
  classification: undefined,
  phases: [],
  tasks: [],
  dependencies: [],
}

export function useAIGeneration(options: UseAIGenerationOptions = {}): UseAIGenerationReturn {
  const [isGenerating, setIsGenerating] = useState(false)
  const [progress, setProgress] = useState<AIProgress>(initialProgress)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const handleEvent = useCallback(
    (event: { type: string; message?: string; data?: unknown }) => {
      const eventType = event.type as AISSEEventType

      switch (eventType) {
        case 'status':
          setProgress((prev) => ({ ...prev, status: event.message || '' }))
          options.onStatus?.(event.message || '')
          break

        case 'classification':
          const classification = event.data as AIClassification
          setProgress((prev) => ({ ...prev, classification }))
          options.onClassification?.(classification)
          break

        case 'phase':
          const phase = event.data as AIPhase
          setProgress((prev) => ({ ...prev, phases: [...prev.phases, phase] }))
          options.onPhase?.(phase)
          break

        case 'task':
          const task = event.data as AITask
          setProgress((prev) => ({ ...prev, tasks: [...prev.tasks, task] }))
          options.onTask?.(task)
          break

        case 'dependency':
          const dependency = event.data as AIDependency
          setProgress((prev) => ({
            ...prev,
            dependencies: [...prev.dependencies, dependency],
          }))
          options.onDependency?.(dependency)
          break

        case 'complete':
          const complete = event.data as AIGenerationComplete
          setProgress((prev) => ({ ...prev, status: 'Complete' }))
          setIsGenerating(false)
          options.onComplete?.(complete)
          break

        case 'error':
          setError(event.message || 'Generation failed')
          setIsGenerating(false)
          options.onError?.(event.message || 'Generation failed')
          break
      }
    },
    [options]
  )

  const generate = useCallback(
    async (request: AIGeneratePlotRequest) => {
      setIsGenerating(true)
      setError(null)
      setProgress(initialProgress)

      try {
        await api.generatePlotAI({ ...request, stream: true }, handleEvent)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Generation failed'
        setError(message)
        setIsGenerating(false)
        options.onError?.(message)
      }
    },
    [handleEvent, options]
  )

  const reset = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setIsGenerating(false)
    setError(null)
    setProgress(initialProgress)
  }, [])

  return {
    generate,
    isGenerating,
    progress,
    error,
    reset,
  }
}
