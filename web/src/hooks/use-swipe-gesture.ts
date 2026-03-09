// =============================================================================
// USE SWIPE GESTURE — Pointer-event-based horizontal swipe detection
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'

interface UseSwipeGestureOptions {
  onSwipeLeft: () => void
  onSwipeRight: () => void
  threshold?: number
  enabled?: boolean
}

interface SwipeState {
  isDragging: boolean
  direction: 'left' | 'right' | null
  progress: number // 0–1
}

export function useSwipeGesture({
  onSwipeLeft,
  onSwipeRight,
  threshold = 120,
  enabled = true,
}: UseSwipeGestureOptions) {
  const [state, setState] = useState<SwipeState>({ isDragging: false, direction: null, progress: 0 })
  const [style, setStyle] = useState<React.CSSProperties>({})
  const startX = useRef(0)
  const startY = useRef(0)
  const dragging = useRef(false)
  const locked = useRef(false) // true once we commit to horizontal drag
  const pointerIdRef = useRef<number | null>(null)
  const captureElRef = useRef<HTMLElement | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clean up pending timeouts on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return
      dragging.current = true
      locked.current = false
      startX.current = e.clientX
      startY.current = e.clientY
      pointerIdRef.current = e.pointerId
      captureElRef.current = e.currentTarget as HTMLElement
      captureElRef.current.setPointerCapture(e.pointerId)
      setState({ isDragging: true, direction: null, progress: 0 })
      setStyle({ transition: 'none' })
    },
    [enabled],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return
      const dx = e.clientX - startX.current
      const dy = e.clientY - startY.current

      // If not yet locked, check if this is a horizontal or vertical gesture
      if (!locked.current) {
        const absDx = Math.abs(dx)
        const absDy = Math.abs(dy)
        if (absDx < 5 && absDy < 5) return // too small
        if (absDy > absDx) {
          // Vertical — cancel swipe, release capture, let scroll happen
          dragging.current = false
          if (captureElRef.current && pointerIdRef.current !== null) {
            try {
              captureElRef.current.releasePointerCapture(pointerIdRef.current)
            } catch {
              // Already released
            }
          }
          setState({ isDragging: false, direction: null, progress: 0 })
          setStyle({ transition: 'transform 0.3s ease' })
          return
        }
        locked.current = true
      }

      const rotation = Math.min(Math.max(dx * 0.1, -15), 15)
      const verticalShift = Math.abs(dx) * 0.05
      const progress = Math.min(Math.abs(dx) / threshold, 1)
      const dir = dx > 0 ? 'right' : dx < 0 ? 'left' : null

      setState({ isDragging: true, direction: dir, progress })
      setStyle({
        transform: `translate(${dx}px, ${verticalShift}px) rotate(${rotation}deg)`,
        transition: 'none',
      })
    },
    [threshold],
  )

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return
      dragging.current = false
      const dx = e.clientX - startX.current

      if (Math.abs(dx) > threshold) {
        // Swipe confirmed — animate off-screen
        const direction = dx > 0 ? 1 : -1
        setStyle({
          transform: `translate(${direction * 150}%, 0) rotate(${direction * 20}deg)`,
          opacity: 0,
          transition: 'transform 0.35s ease, opacity 0.35s ease',
        })
        setState({ isDragging: false, direction: dx > 0 ? 'right' : 'left', progress: 1 })

        // Fire callback after animation
        timeoutRef.current = setTimeout(() => {
          if (dx > 0) onSwipeRight()
          else onSwipeLeft()
        }, 350)
      } else {
        // Spring back
        setStyle({
          transform: 'translate(0, 0) rotate(0deg)',
          transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        })
        setState({ isDragging: false, direction: null, progress: 0 })
      }
    },
    [threshold, onSwipeLeft, onSwipeRight],
  )

  const onPointerCancel = useCallback(() => {
    dragging.current = false
    setStyle({
      transform: 'translate(0, 0) rotate(0deg)',
      transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
    })
    setState({ isDragging: false, direction: null, progress: 0 })
  }, [])

  const reset = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setStyle({})
    setState({ isDragging: false, direction: null, progress: 0 })
  }, [])

  return {
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
    style,
    ...state,
    reset,
  }
}
