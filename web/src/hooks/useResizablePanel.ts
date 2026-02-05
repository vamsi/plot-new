import { useState, useEffect, useCallback, useRef } from 'react'

// =============================================================================
// useResizablePanel
// Provides drag-to-resize functionality for panels (horizontal or vertical)
// =============================================================================

interface UseResizablePanelOptions {
  minSize: number
  maxSize: number
  defaultSize: number
  direction: 'horizontal' | 'vertical'
}

interface UseResizablePanelReturn {
  size: number
  setSize: (size: number) => void
  isDragging: boolean
  handleMouseDown: (e: React.MouseEvent) => void
  containerRef: React.RefObject<HTMLDivElement | null>
}

export function useResizablePanel({
  minSize,
  maxSize,
  defaultSize,
  direction,
}: UseResizablePanelOptions): UseResizablePanelReturn {
  const [size, setSize] = useState(defaultSize)
  const [isDragging, setIsDragging] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return

      const containerRect = containerRef.current.getBoundingClientRect()
      let newSize: number

      if (direction === 'horizontal') {
        // Resize from left edge (for right-side panels)
        newSize = window.innerWidth - e.clientX
      } else {
        // Resize from top edge (for bottom panels)
        newSize = containerRect.bottom - e.clientY
      }

      setSize(Math.min(maxSize, Math.max(minSize, newSize)))
    }

    const handleMouseUp = () => setIsDragging(false)

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, direction, minSize, maxSize])

  return {
    size,
    setSize,
    isDragging,
    handleMouseDown,
    containerRef,
  }
}
