// =============================================================================
// TIMELINE DRAG HOOK — 3-phase drag state machine (pending → active → committed)
// =============================================================================

import { useState, useRef, useCallback, useEffect } from 'react'
import type { Card } from '@/types'
import type { DragState } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import { cardToDayRange } from './timeline-utils'

interface UseTimelineDragOptions {
  anchor: Date
  dayWidth: number
  localCardsRef: React.RefObject<Card[]>
  containerRef: React.RefObject<HTMLDivElement | null>
  onCardClick: (cardId: string) => void
  onCommit: (cardId: string, updates: Partial<Card>) => void
}

export function useTimelineDrag({
  anchor,
  dayWidth,
  localCardsRef,
  containerRef,
  onCardClick,
  onCommit,
}: UseTimelineDragOptions) {
  const [dragState, _setDragState] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pendingRef = useRef<{ cardId: string; startX: number; startY: number } | null>(null)

  // Keep refs in sync
  const anchorRef = useRef(anchor)
  anchorRef.current = anchor
  const onCardClickRef = useRef(onCardClick)
  onCardClickRef.current = onCardClick
  const onCommitRef = useRef(onCommit)
  onCommitRef.current = onCommit

  const setDragState = useCallback((d: DragState | null) => {
    dragRef.current = d
    _setDragState(d)
  }, [])

  /** Called from bar onMouseDown — begins pending phase */
  const handleBarMouseDown = useCallback((cardId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    pendingRef.current = { cardId, startX: e.clientX, startY: e.clientY }
  }, [])

  useEffect(() => {
    function onMove(e: MouseEvent) {
      // Promote pending → active after threshold
      if (pendingRef.current && !dragRef.current) {
        const p = pendingRef.current
        const dx = e.clientX - p.startX
        const dy = e.clientY - p.startY
        if (Math.abs(dx) < TIMELINE_CONFIG.dragThreshold && Math.abs(dy) < TIMELINE_CONFIG.dragThreshold) return

        pendingRef.current = null

        const card = localCardsRef.current?.find(c => c.id === p.cardId)
        if (!card) return
        const range = cardToDayRange(card, anchorRef.current)
        if (!range) return

        // Detect drag type from click position
        const el = containerRef.current?.querySelector(`[data-card-id="${p.cardId}"]`) as HTMLElement | null
        let type: DragState['type'] = 'move'
        if (el) {
          const r = el.getBoundingClientRect()
          const rx = p.startX - r.left
          if (rx < 8) type = 'resize-left'
          else if (rx > r.width - 8) type = 'resize-right'
        }

        const deltaDays = Math.round(dx / dayWidth)
        setDragState({
          cardId: p.cardId,
          type,
          startX: p.startX,
          originalStartDay: range.startDay,
          originalEndDay: range.endDay,
          deltaDays,
        })
        return
      }

      // Active drag → update deltaDays (snapped to whole days)
      if (dragRef.current) {
        const d = dragRef.current
        const rawPixelDelta = e.clientX - d.startX
        const deltaDays = Math.round(rawPixelDelta / dayWidth)
        if (deltaDays !== d.deltaDays) {
          setDragState({ ...d, deltaDays })
        }
      }
    }

    function onUp() {
      const d = dragRef.current
      if (d) {
        if (d.deltaDays !== 0) {
          const updates: Partial<Card> = {}
          if (d.type === 'move') {
            updates.start_day = d.originalStartDay + d.deltaDays
            updates.end_day = d.originalEndDay + d.deltaDays
          } else if (d.type === 'resize-left') {
            updates.start_day = Math.min(d.originalStartDay + d.deltaDays, d.originalEndDay - 1)
          } else {
            updates.end_day = Math.max(d.originalEndDay + d.deltaDays, d.originalStartDay + 1)
          }
          onCommitRef.current(d.cardId, updates)
        }
        setDragState(null)
        return
      }

      // Pending click (mousedown without exceeding threshold → treat as click)
      if (pendingRef.current) {
        const { cardId } = pendingRef.current
        pendingRef.current = null
        onCardClickRef.current(cardId)
      }
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dayWidth, setDragState, localCardsRef, containerRef])

  return { dragState, handleBarMouseDown }
}
