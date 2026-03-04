// =============================================================================
// USE ARTIFACT EDITOR
// Shared hook for artifact editor state: fetch, debounced save, copy, etc.
// Used by artifact-editor-modal, artifact-canvas, and artifact-page.
// =============================================================================

import { useState, useEffect, useRef, useCallback } from 'react'
import { api } from '@/lib/api'
import { extractText } from '@/lib/artifact-text'
import { toast } from 'sonner'

export interface UseArtifactEditorOptions {
  artifactId: string
  /** Whether the editor is currently active/visible (e.g., modal open) */
  active?: boolean
  /** Pre-loaded content to skip the initial API fetch (avoids double-fetch). */
  initialContent?: Record<string, unknown> | null
}

export interface UseArtifactEditorReturn {
  rawContent: Record<string, unknown> | null
  loading: boolean
  editing: boolean
  copied: boolean
  setEditing: (editing: boolean) => void
  /** Update content with structured data (saves the object as-is) */
  handleStructuredChange: (content: Record<string, unknown>) => void
  handleCopy: () => Promise<void>
}

export function useArtifactEditor({
  artifactId,
  active = true,
  initialContent,
}: UseArtifactEditorOptions): UseArtifactEditorReturn {
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rawContentRef = useRef<Record<string, unknown> | null>(null)
  const initialContentRef = useRef(initialContent)
  initialContentRef.current = initialContent

  const [rawContent, setRawContent] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Fetch artifact content (or use pre-loaded initialContent)
  useEffect(() => {
    if (!active || !artifactId) return
    setEditing(false)

    // Use pre-loaded content if provided — avoids a redundant GET
    if (initialContentRef.current) {
      setRawContent(initialContentRef.current)
      rawContentRef.current = initialContentRef.current
      setLoading(false)
      return
    }

    setLoading(true)
    api.getArtifact(artifactId)
      .then((full) => {
        setRawContent(full.content)
        rawContentRef.current = full.content
      })
      .catch(() => toast.error('Failed to load artifact'))
      .finally(() => setLoading(false))
  }, [artifactId, active])

  // Cleanup save timer
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  const debouncedSave = useCallback(
    (content: Record<string, unknown>) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        api.updateArtifact(artifactId, { content })
          .catch(() => toast.error('Failed to save artifact'))
      }, 800)
    },
    [artifactId],
  )

  const handleStructuredChange = useCallback(
    (content: Record<string, unknown>) => {
      setRawContent(content)
      rawContentRef.current = content
      debouncedSave(content)
    },
    [debouncedSave],
  )

  // Compute text lazily on copy — avoids running extractText on every keystroke
  const handleCopy = useCallback(async () => {
    try {
      const text = extractText(rawContentRef.current)
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* noop */
    }
  }, [])

  return {
    rawContent,
    loading,
    editing,
    copied,
    setEditing,
    handleStructuredChange,
    handleCopy,
  }
}
