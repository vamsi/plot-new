// =============================================================================
// TIMELINE VIEW — Main orchestrator
// Day-level Gantt chart with drag-to-move, drag-to-resize, resizable left
// panel, and grab-to-pan scrolling.
//
// All coordinate math uses integer day arithmetic (DST-proof).
// Card positions are derived from `cardToDayRange()` which handles both
// start_day/end_day cards and due_date-only cards consistently.
// =============================================================================

import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Card } from '@/types'
import type { LayoutProps } from '../shared'
import { TIMELINE_CONFIG } from './timeline-types'
import { resolveAnchor, addDays, daysBetween, buildDays, buildMonths } from './timeline-utils'
import { useTimelineDrag } from './use-timeline-drag'
import { useTimelinePan } from './use-timeline-pan'
import { TimelineHeader } from './timeline-header'
import { TimelineLeftPanel } from './timeline-left-panel'
import { TimelineGrid } from './timeline-grid'

export function TimelineView({
  phases,
  cards,
  onCardClick,
  onCardUpdate: onCardUpdateProp,
  properties,
  collaborators,
  planStartDate,
}: LayoutProps) {
  const { dayWidth, daysToShow, daysBefore, navStep } = TIMELINE_CONFIG

  // ── State ──
  const [navOffset, setNavOffset] = useState(0)
  const [localCards, setLocalCards] = useState(cards)
  const containerRef = useRef<HTMLDivElement>(null)
  const scrolledRef = useRef(false)

  // Sync cards from parent
  useEffect(() => { setLocalCards(cards) }, [cards])

  // Keep localCards accessible from drag hook via ref
  const localCardsRef = useRef(localCards)
  localCardsRef.current = localCards

  // ── Anchor: the reference date for day offsets ──
  const anchor = useMemo(
    () => resolveAnchor(planStartDate, cards),
    [planStartDate, cards],
  )

  // ── View computation ──
  const today = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  const viewStartDate = useMemo(
    () => addDays(today, -daysBefore + navOffset),
    [today, daysBefore, navOffset],
  )

  const viewStartDay = useMemo(
    () => daysBetween(anchor, viewStartDate),
    [anchor, viewStartDate],
  )

  const days = useMemo(() => buildDays(viewStartDate, daysToShow), [viewStartDate, daysToShow])
  const months = useMemo(() => buildMonths(days), [days])
  const totalWidth = daysToShow * dayWidth

  // Today line position
  const todayPos = useMemo(() => {
    const todayDay = daysBetween(anchor, today)
    const px = (todayDay - viewStartDay) * dayWidth
    if (px < 0 || px > totalWidth) return null
    return px
  }, [anchor, today, viewStartDay, dayWidth, totalWidth])

  // ── Scroll viewport accessor ──
  const getViewport = useCallback(() => {
    return containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
  }, [])

  // ── Drag hook ──
  const handleCommit = useCallback((cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
    onCardUpdateProp?.(cardId, updates)
  }, [onCardUpdateProp])

  const { dragState, handleBarMouseDown } = useTimelineDrag({
    anchor,
    dayWidth,
    localCardsRef,
    containerRef,
    onCardClick,
    onCommit: handleCommit,
  })

  // ── Pan + resize hook ──
  const {
    isPanning,
    leftWidth,
    isResizing,
    handleGridMouseDown,
    handleDividerMouseDown,
  } = useTimelinePan({ containerRef, getViewport })

  // ── Scroll to today on mount ──
  useEffect(() => {
    if (scrolledRef.current) return
    const id = setTimeout(() => {
      const vp = getViewport()
      if (!vp) return
      vp.scrollLeft = Math.max(0, daysBefore * dayWidth - 200)
      scrolledRef.current = true
    }, 80)
    return () => clearTimeout(id)
  }, [getViewport, daysBefore, dayWidth])

  const scrollToToday = useCallback(() => {
    setNavOffset(0)
    setTimeout(() => {
      const vp = getViewport()
      if (vp) vp.scrollLeft = Math.max(0, daysBefore * dayWidth - 200)
    }, 80)
  }, [getViewport, daysBefore, dayWidth])

  // ── Card update for left panel property edits ──
  const handleCardUpdate = useCallback((cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
    onCardUpdateProp?.(cardId, updates)
  }, [onCardUpdateProp])

  // ── Cursor / interaction state ──
  const isInteracting = !!dragState || isPanning || isResizing
  const cursor = isResizing
    ? 'col-resize'
    : isPanning
      ? 'grabbing'
      : dragState
        ? (dragState.type === 'move' ? 'grabbing' : 'ew-resize')
        : undefined

  return (
    <div
      ref={containerRef}
      className={cn('h-full flex flex-col bg-background', isInteracting && 'select-none')}
      style={{ cursor }}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setNavOffset(o => o - navStep)}>
            <ChevronLeftIcon size={14} />
          </Button>
          <Button variant="ghost" size="sm" className="text-xs h-7 px-2" onClick={scrollToToday}>
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setNavOffset(o => o + navStep)}>
            <ChevronRightIcon size={14} />
          </Button>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{localCards.length} tasks</span>
          {dragState && (
            <span className="text-primary font-medium">
              {dragState.type === 'move' ? 'Moving…' : 'Resizing…'}
            </span>
          )}
        </div>
      </div>

      {/* Scrollable Content */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="flex">
          {/* Left Panel */}
          <TimelineLeftPanel
            phases={phases}
            localCards={localCards}
            leftWidth={leftWidth}
            isResizing={isResizing}
            dragState={dragState}
            properties={properties}
            collaborators={collaborators}
            onCardClick={onCardClick}
            onCardUpdate={handleCardUpdate}
            onDividerMouseDown={handleDividerMouseDown}
          />

          {/* Right Panel: Day Grid */}
          <div
            className="flex-1 relative"
            style={{ minWidth: totalWidth, cursor: isPanning ? 'grabbing' : 'grab' }}
            onMouseDown={handleGridMouseDown}
          >
            <TimelineHeader days={days} months={months} />
            <TimelineGrid
              phases={phases}
              localCards={localCards}
              days={days}
              anchor={anchor}
              viewStartDay={viewStartDay}
              dragState={dragState}
              todayPos={todayPos}
              onBarMouseDown={handleBarMouseDown}
            />
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}
