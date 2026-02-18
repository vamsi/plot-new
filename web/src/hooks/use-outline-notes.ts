// =============================================================================
// USE OUTLINE NOTES HOOK
// Manages outline notes state: attachments fetching, debounced content save
// =============================================================================

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { api } from '@/lib/api'
import type { Attachment, Task } from '@/types'

export interface OverviewData {
  blob: Record<string, unknown>
  text: string
  html: string
}

interface UseOutlineNotesOptions {
  planId: string
  tasks: Task[]
  enabled: boolean
}

interface AttachmentGroup {
  taskId: string
  taskTitle: string
  attachments: Attachment[]
}

export function useOutlineNotes({ planId, tasks, enabled }: UseOutlineNotesOptions) {
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false)

  // Track pending content for debounced save
  const pendingContentRef = useRef<OverviewData | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fetch plan attachments
  useEffect(() => {
    if (!enabled) return

    setIsLoadingAttachments(true)
    api.getPlanAttachments(planId)
      .then(setAttachments)
      .catch(() => setAttachments([]))
      .finally(() => setIsLoadingAttachments(false))
  }, [planId, enabled])

  // Group attachments by task
  const attachmentsByTask = useMemo((): AttachmentGroup[] => {
    const taskMap = new Map(tasks.map(c => [c.id, c.title]))
    const groups = new Map<string, Attachment[]>()

    for (const att of attachments) {
      const list = groups.get(att.task_id) ?? []
      list.push(att)
      groups.set(att.task_id, list)
    }

    return Array.from(groups.entries()).map(([taskId, atts]) => ({
      taskId,
      taskTitle: taskMap.get(taskId) ?? 'Untitled Task',
      attachments: atts,
    }))
  }, [attachments, tasks])

  // Flush pending content to API
  const flushContent = useCallback(() => {
    if (pendingContentRef.current !== null) {
      const { blob, text, html } = pendingContentRef.current
      api.flushOverviewContent(planId, {
        overview_blob: blob,
        overview_text: text,
        overview_html: html,
      })
      pendingContentRef.current = null
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }, [planId])

  // Debounced save (1 second)
  const saveContent = useCallback((data: OverviewData) => {
    pendingContentRef.current = data

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
    }

    saveTimerRef.current = setTimeout(() => {
      if (pendingContentRef.current !== null) {
        const { blob, text, html } = pendingContentRef.current
        api.updatePlan(planId, {
          overview_blob: blob,
          overview_text: text,
          overview_html: html,
        } as Record<string, unknown>)
          .catch(() => {})
        pendingContentRef.current = null
      }
    }, 1000)
  }, [planId])

  // Flush on unmount and beforeunload
  useEffect(() => {
    const handleBeforeUnload = () => flushContent()
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      flushContent()
    }
  }, [flushContent])

  return {
    attachments,
    attachmentsByTask,
    isLoadingAttachments,
    saveContent,
    flushContent,
  }
}
