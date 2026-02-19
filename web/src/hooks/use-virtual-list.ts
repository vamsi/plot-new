// =============================================================================
// USE VIRTUAL LIST
// Thin wrapper around @tanstack/react-virtual for consistent config
// =============================================================================

import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'

interface UseVirtualListOptions {
  count: number
  estimateSize: number
  overscan?: number
  enabled?: boolean
  getScrollElement?: () => HTMLElement | null
  scrollMargin?: number
}

export function useVirtualList({
  count,
  estimateSize,
  overscan = 10,
  enabled = true,
  getScrollElement,
  scrollMargin,
}: UseVirtualListOptions) {
  const parentRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: enabled ? count : 0,
    getScrollElement: getScrollElement ?? (() => parentRef.current),
    estimateSize: () => estimateSize,
    overscan,
    ...(scrollMargin != null && { scrollMargin }),
  })

  return {
    parentRef,
    virtualizer,
    virtualItems: virtualizer.getVirtualItems(),
    totalSize: virtualizer.getTotalSize(),
  }
}
