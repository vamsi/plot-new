// =============================================================================
// TIMELINE VIEW — Main orchestrator
// Day-level Gantt chart with drag-to-move, drag-to-resize, resizable left
// panel, grab-to-pan scrolling, and zoom levels (week/month/quarter/year).
//
// All coordinate math uses integer day arithmetic (DST-proof).
// Task positions are derived from `taskToDayRange()` which uses due_date
// to compute bar positions consistently.
// =============================================================================

import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { useMobile } from '@/hooks/use-mobile'
import type { Task } from '@/types'
import type { LayoutProps } from '../shared'
import { groupTasks } from '../shared'
import { ZOOM_CONFIGS } from './timeline-types'
import type { ZoomLevel } from './timeline-types'
import { resolveAnchor, addDays, daysBetween, buildDays, buildHeaderSpans, buildMonthDividers } from './timeline-utils'
import { useTimelineDrag } from './use-timeline-drag'
import { useTimelinePan } from './use-timeline-pan'
import { TimelineHeader } from './timeline-header'
import { TimelineLeftPanel } from './timeline-left-panel'
import { TimelineGrid } from './timeline-grid'

const ZOOM_LEVELS: ZoomLevel[] = ['week', 'month', 'quarter', 'year']

const ZOOM_LABELS: Record<ZoomLevel, string> = {
  week: 'Week',
  month: 'Month',
  quarter: 'Quarter',
  year: 'Year',
}

/** Top/bottom header groupings per zoom level */
const ZOOM_HEADER_CONFIG: Record<ZoomLevel, { top: 'month' | 'quarter' | 'year'; bottom: 'day' | 'week' | 'month' }> = {
  week:    { top: 'month',   bottom: 'day' },
  month:   { top: 'month',   bottom: 'week' },
  quarter: { top: 'quarter', bottom: 'month' },
  year:    { top: 'year',    bottom: 'month' },
}

export function TimelineView({
  tasks,
  onTaskClick,
  onTaskUpdate: onTaskUpdateProp,
  properties,
  collaborators,
  plotStartDate,
  viewSettings,
  propertyDefinitions,
}: LayoutProps) {
  const isMobile = useMobile()

  // ── Zoom state ──
  const [zoom, setZoom] = useState<ZoomLevel>('week')
  const zoomConfig = ZOOM_CONFIGS[zoom]
  const { dayWidth, daysToShow, daysBefore, navStep } = zoomConfig

  // ── State ──
  const [navOffset, setNavOffset] = useState(0)
  const [localTasks, setLocalTasks] = useState(tasks)
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const scrolledRef = useRef(false)

  // Sync tasks from parent
  useEffect(() => { setLocalTasks(tasks) }, [tasks])

  // ── Groups ──
  const currentGroupBy = viewSettings?.groupBy ?? 'status'
  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, propertyDefinitions])

  // Keep localTasks accessible from drag hook via ref
  const localTasksRef = useRef(localTasks)
  localTasksRef.current = localTasks

  // ── Anchor: the reference date for day offsets ──
  const anchor = useMemo(
    () => resolveAnchor(plotStartDate, tasks),
    [plotStartDate, tasks],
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
  const totalWidth = daysToShow * dayWidth

  // ── Header spans (zoom-aware) ──
  const headerConfig = ZOOM_HEADER_CONFIG[zoom]
  const topSpans = useMemo(() => buildHeaderSpans(days, headerConfig.top), [days, headerConfig.top])
  const bottomSpans = useMemo(() => buildHeaderSpans(days, headerConfig.bottom), [days, headerConfig.bottom])

  // ── Month dividers (quarter/year zoom) ──
  const monthDividers = useMemo(
    () => (zoom === 'quarter' || zoom === 'year') ? buildMonthDividers(days, dayWidth) : [],
    [zoom, days, dayWidth],
  )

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
  const handleCommit = useCallback((taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }, [onTaskUpdateProp])

  const { dragState, handleBarMouseDown } = useTimelineDrag({
    anchor,
    dayWidth,
    localTasksRef,
    containerRef,
    onTaskClick,
    onCommit: handleCommit,
  })

  // ── Pan + resize hook ──
  const {
    isPanning,
    leftWidth,
    isResizing,
    handleGridMouseDown,
    handleGridTouchStart,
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

  // ── Zoom change handler ──
  const handleZoomChange = useCallback((newZoom: ZoomLevel) => {
    setZoom(newZoom)
    setNavOffset(0)
    scrolledRef.current = false
    // Let the new daysBefore/dayWidth take effect, then scroll to today
    setTimeout(() => {
      const vp = getViewport()
      if (!vp) return
      const cfg = ZOOM_CONFIGS[newZoom]
      vp.scrollLeft = Math.max(0, cfg.daysBefore * cfg.dayWidth - 200)
      scrolledRef.current = true
    }, 80)
  }, [getViewport])

  // ── Task update for left panel property edits ──
  const handleTaskUpdate = useCallback((taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }, [onTaskUpdateProp])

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
      <div className="flex items-center justify-between px-3 md:px-5 py-2 md:py-2.5 border-b border-border flex-shrink-0 overflow-x-auto scrollbar-hide">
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

          <Separator orientation="vertical" className="mx-2 h-5" />

          {/* Zoom selector */}
          {ZOOM_LEVELS.map(level => (
            <Button
              key={level}
              variant={zoom === level ? 'secondary' : 'ghost'}
              size="sm"
              className="text-xs h-7 px-2"
              onClick={() => handleZoomChange(level)}
            >
              {ZOOM_LABELS[level]}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{localTasks.length} tasks</span>
          {dragState && (
            <span className="text-primary font-medium">
              {dragState.type === 'move' ? 'Moving...' : 'Resizing...'}
            </span>
          )}
        </div>
      </div>

      {/* Scrollable Content */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="flex">
          {/* Left Panel — collapsed on mobile */}
          {!isMobile && (
            <TimelineLeftPanel
              groups={groups}
              leftWidth={leftWidth}
              isResizing={isResizing}
              dragState={dragState}
              properties={properties}
              collaborators={collaborators}
              onTaskClick={onTaskClick}
              onTaskUpdate={handleTaskUpdate}
              onDividerMouseDown={handleDividerMouseDown}
            />
          )}

          {/* Right Panel: Day Grid */}
          <div
            className="flex-1 relative"
            style={{ minWidth: totalWidth, cursor: isPanning ? 'grabbing' : 'grab' }}
            onMouseDown={handleGridMouseDown}
            onTouchStart={handleGridTouchStart}
          >
            <TimelineHeader
              days={days}
              zoom={zoom}
              dayWidth={dayWidth}
              topSpans={topSpans}
              bottomSpans={bottomSpans}
            />
            <TimelineGrid
              groups={groups}
              tasks={localTasks}
              days={days}
              anchor={anchor}
              viewStartDay={viewStartDay}
              dragState={dragState}
              todayPos={todayPos}
              onBarMouseDown={handleBarMouseDown}
              zoom={zoom}
              dayWidth={dayWidth}
              monthDividers={monthDividers}
              hoveredTaskId={hoveredTaskId}
              onTaskHover={setHoveredTaskId}
            />
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}
