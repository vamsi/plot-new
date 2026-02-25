// =============================================================================
// TIMELINE DRAG HOOK — 3-phase drag state machine (pending → active → committed)
// =============================================================================

import { useState, useRef, useCallback, useEffect } from 'react'
import type { Task } from '@/types'
import type { DragState } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import { taskToDayRange, addDays } from './timeline-utils'

interface UseTimelineDragOptions {
  anchor: Date
  dayWidth: number
  localTasksRef: React.RefObject<Task[]>
  containerRef: React.RefObject<HTMLDivElement | null>
  onTaskClick: (taskId: string) => void
  onCommit: (taskId: string, updates: Partial<Task>) => void
}

export function useTimelineDrag({
  anchor,
  dayWidth,
  localTasksRef,
  containerRef,
  onTaskClick,
  onCommit,
}: UseTimelineDragOptions) {
  const [dragState, _setDragState] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pendingRef = useRef<{ taskId: string; startX: number; startY: number } | null>(null)

  // Keep refs in sync
  const anchorRef = useRef(anchor)
  anchorRef.current = anchor
  const onTaskClickRef = useRef(onTaskClick)
  onTaskClickRef.current = onTaskClick
  const onCommitRef = useRef(onCommit)
  onCommitRef.current = onCommit

  const setDragState = useCallback((d: DragState | null) => {
    dragRef.current = d
    _setDragState(d)
  }, [])

  /** Called from bar onMouseDown — begins pending phase */
  const handleBarMouseDown = useCallback((taskId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    pendingRef.current = { taskId, startX: e.clientX, startY: e.clientY }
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

        const task = localTasksRef.current?.find(c => c.id === p.taskId)
        if (!task) return
        const range = taskToDayRange(task, anchorRef.current)
        if (!range) return

        // Detect drag type from click position
        const el = containerRef.current?.querySelector(`[data-task-id="${p.taskId}"]`) as HTMLElement | null
        let type: DragState['type'] = 'move'
        if (el) {
          const r = el.getBoundingClientRect()
          const rx = p.startX - r.left
          if (rx < 8) type = 'resize-left'
          else if (rx > r.width - 8) type = 'resize-right'
        }

        const deltaDays = Math.round(dx / dayWidth)
        setDragState({
          taskId: p.taskId,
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

    function formatDate(date: Date): string {
      const yyyy = date.getFullYear()
      const mm = String(date.getMonth() + 1).padStart(2, '0')
      const dd = String(date.getDate()).padStart(2, '0')
      return `${yyyy}-${mm}-${dd}`
    }

    function onUp() {
      const d = dragRef.current
      if (d) {
        if (d.deltaDays !== 0) {
          const updates: Partial<Task> = {}

          if (d.type === 'move') {
            // Shift both dates by deltaDays
            updates.start_date = formatDate(addDays(anchorRef.current, d.originalStartDay + d.deltaDays))
            updates.due_date = formatDate(addDays(anchorRef.current, d.originalEndDay + d.deltaDays))
          } else if (d.type === 'resize-left') {
            // Only change start_date, clamp so it stays before endDay
            const newStartDay = Math.min(d.originalStartDay + d.deltaDays, d.originalEndDay - 1)
            updates.start_date = formatDate(addDays(anchorRef.current, newStartDay))
            // Lock due_date so width persists
            updates.due_date = formatDate(addDays(anchorRef.current, d.originalEndDay))
          } else if (d.type === 'resize-right') {
            // Only change due_date, clamp so it stays after startDay
            const newEndDay = Math.max(d.originalEndDay + d.deltaDays, d.originalStartDay + 1)
            updates.due_date = formatDate(addDays(anchorRef.current, newEndDay))
            // Lock start_date so width persists
            updates.start_date = formatDate(addDays(anchorRef.current, d.originalStartDay))
          }

          onCommitRef.current(d.taskId, updates)
        }
        setDragState(null)
        return
      }

      // Pending click (mousedown without exceeding threshold → treat as click)
      if (pendingRef.current) {
        const { taskId } = pendingRef.current
        pendingRef.current = null
        onTaskClickRef.current(taskId)
      }
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dayWidth, setDragState, localTasksRef, containerRef])

  return { dragState, handleBarMouseDown }
}
