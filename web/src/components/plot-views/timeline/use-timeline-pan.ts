// =============================================================================
// TIMELINE PAN + PANEL RESIZE HOOK
// =============================================================================

import { useState, useRef, useCallback, useEffect } from 'react'
import { TIMELINE_CONFIG } from './timeline-types'

interface UseTimelinePanOptions {
  containerRef: React.RefObject<HTMLDivElement | null>
  getViewport: () => HTMLElement | null
}

export function useTimelinePan({ containerRef, getViewport }: UseTimelinePanOptions) {
  const [isPanning, setIsPanning] = useState(false)
  const [leftWidth, setLeftWidth] = useState<number>(TIMELINE_CONFIG.defaultLeftWidth)
  const [isResizing, setIsResizing] = useState(false)

  const panRef = useRef<{ startX: number; startScrollLeft: number } | null>(null)
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const handleGridMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-task-id]')) return
    e.preventDefault()
    const vp = getViewport()
    if (!vp) return
    panRef.current = { startX: e.clientX, startScrollLeft: vp.scrollLeft }
    setIsPanning(true)
  }, [getViewport])

  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    resizeRef.current = { startX: e.clientX, startWidth: leftWidth }
    setIsResizing(true)
  }, [leftWidth])

  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (resizeRef.current) {
        const dx = e.clientX - resizeRef.current.startX
        setLeftWidth(Math.min(
          TIMELINE_CONFIG.maxLeftWidth,
          Math.max(TIMELINE_CONFIG.minLeftWidth, resizeRef.current.startWidth + dx),
        ))
        return
      }

      if (panRef.current) {
        const vp = containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
        if (vp) vp.scrollLeft = panRef.current.startScrollLeft - (e.clientX - panRef.current.startX)
      }
    }

    function onUp() {
      if (resizeRef.current) {
        resizeRef.current = null
        setIsResizing(false)
        return
      }
      if (panRef.current) {
        panRef.current = null
        setIsPanning(false)
      }
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [containerRef])

  return {
    isPanning,
    leftWidth,
    isResizing,
    handleGridMouseDown,
    handleDividerMouseDown,
  }
}
