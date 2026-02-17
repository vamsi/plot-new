// =============================================================================
// USE OUTLINE NOTES HOOK
// Manages outline notes state: attachments fetching, debounced content save
// =============================================================================

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { api } from '@/lib/api'
import type { Attachment, Card } from '@/types'

export interface OverviewData {
  blob: Record<string, unknown>
  text: string
  html: string
}

interface UseOutlineNotesOptions {
  planId: string
  cards: Card[]
  enabled: boolean
}

interface AttachmentGroup {
  cardId: string
  cardTitle: string
  attachments: Attachment[]
}

export function useOutlineNotes({ planId, cards, enabled }: UseOutlineNotesOptions) {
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

  // Group attachments by card
  const attachmentsByCard = useMemo((): AttachmentGroup[] => {
    const cardMap = new Map(cards.map(c => [c.id, c.title]))
    const groups = new Map<string, Attachment[]>()

    for (const att of attachments) {
      const list = groups.get(att.card_id) ?? []
      list.push(att)
      groups.set(att.card_id, list)
    }

    return Array.from(groups.entries()).map(([cardId, atts]) => ({
      cardId,
      cardTitle: cardMap.get(cardId) ?? 'Untitled Card',
      attachments: atts,
    }))
  }, [attachments, cards])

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
    attachmentsByCard,
    isLoadingAttachments,
    saveContent,
    flushContent,
  }
}
