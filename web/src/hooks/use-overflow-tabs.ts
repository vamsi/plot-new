import { useRef, useState, useCallback, useEffect, type RefObject } from 'react'

// =============================================================================
// USE OVERFLOW TABS HOOK
// Determines which tab items are visible vs overflowed based on container width.
// Uses a hidden measurement row so tab widths are always measurable.
// =============================================================================

interface UseOverflowTabsOptions<T extends { id: string }> {
  items: T[]
  activeId: string
}

interface UseOverflowTabsReturn<T extends { id: string }> {
  containerRef: RefObject<HTMLDivElement | null>
  measureRowRef: RefObject<HTMLDivElement | null>
  getMeasureRef: (id: string) => (el: HTMLElement | null) => void
  visibleItems: T[]
  overflowItems: T[]
}

// Reserve space for the "more" button (~44px) and add button (~40px) + gaps
const MORE_BUTTON_WIDTH = 44
const ADD_BUTTON_WIDTH = 40
const GAP = 4 // gap-1 = 0.25rem = 4px

export function useOverflowTabs<T extends { id: string }>({
  items,
  activeId,
}: UseOverflowTabsOptions<T>): UseOverflowTabsReturn<T> {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const measureRowRef = useRef<HTMLDivElement | null>(null)
  const measureRefs = useRef<Map<string, HTMLElement>>(new Map())

  const [visibleIds, setVisibleIds] = useState<Set<string>>(
    new Set(items.map(i => i.id))
  )

  const getMeasureRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) {
        measureRefs.current.set(id, el)
      } else {
        measureRefs.current.delete(id)
      }
    },
    []
  )

  const calculate = useCallback(() => {
    const container = containerRef.current
    if (!container || items.length === 0) {
      setVisibleIds(new Set(items.map(i => i.id)))
      return
    }

    const containerWidth = container.offsetWidth

    // Measure each tab from the hidden measurement row
    const widths = new Map<string, number>()
    for (const item of items) {
      const el = measureRefs.current.get(item.id)
      if (el) {
        widths.set(item.id, el.offsetWidth)
      }
    }

    // Always reserve space for the add button
    let available = containerWidth - ADD_BUTTON_WIDTH - GAP

    // First, check if everything fits without a "more" button
    let totalNeeded = 0
    for (let i = 0; i < items.length; i++) {
      totalNeeded += (widths.get(items[i].id) ?? 0) + (i > 0 ? GAP : 0)
    }

    if (totalNeeded <= available) {
      setVisibleIds(new Set(items.map(i => i.id)))
      return
    }

    // Not everything fits — reserve space for the "more" button
    available -= MORE_BUTTON_WIDTH + GAP

    // Guarantee the active tab is visible
    const activeWidth = widths.get(activeId) ?? 0
    let used = activeWidth

    const visible = new Set<string>()
    visible.add(activeId)

    // Fill remaining space left-to-right with other tabs
    for (const item of items) {
      if (item.id === activeId) continue
      const w = widths.get(item.id) ?? 0
      const needed = w + GAP // gap before this tab
      if (used + needed <= available) {
        visible.add(item.id)
        used += needed
      } else {
        break // stop at first tab that doesn't fit to maintain order
      }
    }

    setVisibleIds(visible)
  }, [items, activeId])

  // Recalculate on item/activeId changes
  useEffect(() => {
    calculate()
  }, [calculate])

  // Watch container for size changes
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const observer = new ResizeObserver(() => {
      calculate()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [calculate])

  // Also recalculate after measurement row renders (fonts loaded, etc.)
  useEffect(() => {
    const frame = requestAnimationFrame(calculate)
    return () => cancelAnimationFrame(frame)
  }, [calculate])

  const visibleItems = items.filter(i => visibleIds.has(i.id))
  const overflowItems = items.filter(i => !visibleIds.has(i.id))

  return {
    containerRef,
    measureRowRef,
    getMeasureRef,
    visibleItems,
    overflowItems,
  }
}
