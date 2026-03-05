// =============================================================================
// USE ARTIFACT GENERATION
// Shared hook for generating artifacts from hint tiles. Used by both
// TaskDetails (inline task view) and TaskBrief (outline expansion).
// Supports parallel generation — multiple hints can generate simultaneously.
// Shows a confirm dialog before generation to choose post-generation task status.
// =============================================================================

import { useState, useCallback, useMemo } from 'react'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import type { Artifact } from '@/types'

type ArtifactHint = { type: string; title: string }
type PostGenStatus = 'review' | 'done' | null

interface UseArtifactGenerationOptions {
  taskId: string
  artifacts: Artifact[]
  hints: ArtifactHint[]
  onGenerated?: () => void
}

export function useArtifactGeneration({ taskId, artifacts, hints, onGenerated }: UseArtifactGenerationOptions) {
  const [generatingHints, setGeneratingHints] = useState<Set<string>>(new Set())
  const [pendingHint, setPendingHint] = useState<ArtifactHint | null>(null)

  const filteredHints = useMemo(() => {
    const existingTitles = new Set(artifacts.map((a) => a.title.toLowerCase()))
    return hints.filter((h) => !existingTitles.has(h.title.toLowerCase()))
  }, [artifacts, hints])

  // Step 1: User clicks a hint → opens confirm dialog
  const requestGeneration = useCallback((hint: ArtifactHint) => {
    setPendingHint(hint)
  }, [])

  // Step 2: User confirms in dialog → start generation
  const confirmGeneration = useCallback(async (postStatus: PostGenStatus) => {
    if (!pendingHint || !taskId) return
    const hint = pendingHint
    setPendingHint(null)

    setGeneratingHints(prev => new Set(prev).add(hint.title))
    try {
      await api.generateArtifactAI(taskId, {
        artifact_type: hint.type as 'document' | 'spreadsheet' | 'checklist' | 'email' | 'code',
        title: hint.title,
        post_generation_status: postStatus,
      })
      toast.success(`Generated: ${hint.title}`)
      onGenerated?.()
    } catch {
      toast.error('Failed to generate artifact')
    } finally {
      setGeneratingHints(prev => {
        const next = new Set(prev)
        next.delete(hint.title)
        return next
      })
    }
  }, [pendingHint, taskId, onGenerated])

  // User dismisses dialog
  const cancelPending = useCallback(() => {
    setPendingHint(null)
  }, [])

  return {
    filteredHints,
    generatingHints,
    pendingHint,
    requestGeneration,
    confirmGeneration,
    cancelPending,
  }
}
