// =============================================================================
// USE ARTIFACT GENERATION
// Shared hook for generating artifacts from hint tiles. Used by both
// TaskDetails (inline task view) and TaskBrief (outline expansion).
// =============================================================================

import { useState, useCallback, useMemo } from 'react'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import type { Artifact } from '@/types'

type ArtifactHint = { type: string; title: string }

interface UseArtifactGenerationOptions {
  taskId: string
  artifacts: Artifact[]
  hints: ArtifactHint[]
  onGenerated?: () => void
}

export function useArtifactGeneration({ taskId, artifacts, hints, onGenerated }: UseArtifactGenerationOptions) {
  const [generatingHint, setGeneratingHint] = useState<string | null>(null)

  const filteredHints = useMemo(() => {
    const existingTitles = new Set(artifacts.map((a) => a.title.toLowerCase()))
    return hints.filter((h) => !existingTitles.has(h.title.toLowerCase()))
  }, [artifacts, hints])

  const generateHint = useCallback(async (hint: ArtifactHint) => {
    if (!taskId) return
    setGeneratingHint(hint.title)
    try {
      await api.generateArtifactAI(taskId, {
        artifact_type: hint.type as 'document' | 'spreadsheet' | 'checklist' | 'email' | 'code',
        title: hint.title,
      })
      toast.success(`Generated: ${hint.title}`)
      onGenerated?.()
    } catch {
      toast.error('Failed to generate artifact')
    } finally {
      setGeneratingHint(null)
    }
  }, [taskId, onGenerated])

  return { filteredHints, generatingHint, generateHint }
}
