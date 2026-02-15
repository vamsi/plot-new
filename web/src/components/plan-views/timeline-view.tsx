// =============================================================================
// TIMELINE VIEW
// Day-level Gantt chart with drag-to-move, drag-to-resize, resizable left
// panel, and grab-to-pan scrolling.
//
// Drag architecture: bars are positioned from card data via getTaskStyle().
// During an active drag, a VISUAL OFFSET (deltaX) is applied on top of the
// base position. Card data is never mutated during drag — only on mouseUp.
// This prevents bars from disappearing when dragged out of view range.
// =============================================================================

import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon, ChevronRightIcon, FlagIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { TIME } from '@/constants'
import type { Card } from '@/types'

import type { PropertiesVisibility } from '@/components/plan'
import {
  type LayoutProps,
  calculateProgress,
  getProgressColorClass,
  getStatusConfig,
  getPriorityConfig,
  DoneCheckbox,
  AssigneeEditor,
} from './shared'

// =============================================================================
// CONSTANTS
// =============================================================================

const DAY_WIDTH = 36
const DAYS_TO_SHOW = 120
const DAYS_BEFORE_TODAY = 30
const ROW_HEIGHT = 40
const HEADER_HEIGHT = 52
const DRAG_THRESHOLD = 5

const MIN_LEFT_WIDTH = 180
const MAX_LEFT_WIDTH = 500
const DEFAULT_LEFT_WIDTH = 280

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

// =============================================================================
// TYPES
// =============================================================================

/** Visual drag state — applied as a pixel offset, never mutates card data */
interface DragVisual {
  cardId: string
  type: 'move' | 'resize-left' | 'resize-right'
  startX: number
  deltaX: number
  originalStartDay: number
  originalEndDay: number
}

// =============================================================================
// LEFT PANEL TASK ROW
// =============================================================================

interface LeftRowProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isActive: boolean
  properties?: PropertiesVisibility
  collaborators?: LayoutProps['collaborators']
}

function LeftTaskRow({ card, onClick, onUpdate, isActive, properties, collaborators }: LeftRowProps) {
  const isDone = card.is_done
  const status = getStatusConfig(card.status)
  const priority = getPriorityConfig(card.priority)

  return (
    <div
      style={{ height: ROW_HEIGHT }}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 px-3 border-b border-border/30 hover:bg-card-hover cursor-pointer group',
        isActive && 'bg-primary/5'
      )}
    >
      <DoneCheckbox
        size="compact"
        isDone={isDone}
        onToggle={() => onUpdate({ is_done: !isDone })}
      />

      <div className={cn('flex-shrink-0 px-1.5 py-0.5 rounded text-[9px] font-medium leading-none', status.badgeClass)}>
        {status.label}
      </div>

      <span
        className={cn(
          'text-xs truncate flex-1 min-w-0',
          isDone ? 'text-muted-foreground line-through' : 'text-muted-foreground group-hover:text-foreground'
        )}
      >
        {card.title}
      </span>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        {properties?.priority !== false && (
          <span className={cn('flex-shrink-0', priority.className)} title={priority.label}>
            <FlagIcon size={10} />
          </span>
        )}
        {properties?.assignee !== false && (
          <AssigneeEditor
            variant="avatar"
            assignedToId={card.assigned_to_id}
            onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
            collaborators={collaborators}
          />
        )}
      </div>
    </div>
  )
}

// =============================================================================
// TASK BAR
// =============================================================================

interface TaskBarProps {
  card: Card
  phaseColor: string
  left: number
  width: number
  isDragging: boolean
  onMouseDown: (e: React.MouseEvent) => void
}

function TaskBar({ card, phaseColor, left, width, isDragging, onMouseDown }: TaskBarProps) {
  const isDone = card.is_done
  const isBlocked = card.status === 'blocked'
  const isInProgress = card.status === 'in_progress'

  const bgColor = isDone
    ? 'hsl(var(--muted-foreground))'
    : isBlocked
      ? 'hsl(var(--status-blocked))'
      : isInProgress
        ? phaseColor
        : `${phaseColor}80`

  return (
    <div
      data-card-id={card.id}
      className={cn(
        'absolute top-1/2 -translate-y-1/2 h-6 rounded-sm group/bar',
        'hover:brightness-110 hover:shadow-sm',
        isDone && 'opacity-40',
        isDragging ? 'cursor-grabbing opacity-80 shadow-lg z-20' : 'cursor-grab',
      )}
      style={{ left, width: Math.max(DAY_WIDTH, width), backgroundColor: bgColor }}
      onMouseDown={onMouseDown}
    >
      <div className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-l-sm" />
      <div className="h-full flex items-center px-2 overflow-hidden pointer-events-none">
        <span className="text-[10px] text-white truncate font-medium">{card.title}</span>
      </div>
      <div className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-r-sm" />
    </div>
  )
}

// =============================================================================
// HELPER: apply drag offset to base bar position
// =============================================================================

function applyDragOffset(
  base: { left: number; width: number },
  drag: DragVisual,
): { left: number; width: number } {
  const { deltaX, type } = drag
  if (type === 'move') return { left: base.left + deltaX, width: base.width }
  if (type === 'resize-left') return { left: base.left + deltaX, width: Math.max(DAY_WIDTH, base.width - deltaX) }
  /* resize-right */ return { left: base.left, width: Math.max(DAY_WIDTH, base.width + deltaX) }
}

// =============================================================================
// TIMELINE VIEW
// =============================================================================

export function TimelineView({ phases, cards, onCardClick, onCardUpdate: onCardUpdateProp, properties, collaborators }: LayoutProps) {
  // ── State ──
  const [offset, setOffset] = useState(0)
  const [localCards, setLocalCards] = useState(cards)
  const [dragVisual, _setDrag] = useState<DragVisual | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const [leftWidth, setLeftWidth] = useState(DEFAULT_LEFT_WIDTH)
  const [isResizing, setIsResizing] = useState(false)

  // Sync cards from parent (always, since we only modify localCards on mouseUp)
  useEffect(() => { setLocalCards(cards) }, [cards])

  // ── Refs (stable across renders — used by global event handlers) ──
  const dragRef = useRef<DragVisual | null>(null)
  const pendingRef = useRef<{ cardId: string; startX: number; startY: number } | null>(null)
  const panRef = useRef<{ startX: number; startScrollLeft: number } | null>(null)
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const scrolledRef = useRef(false)

  // Keep these in refs so global handlers never see stale closures
  const localCardsRef = useRef(localCards)
  const onCardClickRef = useRef(onCardClick)
  const onCardUpdateRef = useRef(onCardUpdateProp)
  localCardsRef.current = localCards
  onCardClickRef.current = onCardClick
  onCardUpdateRef.current = onCardUpdateProp

  /** Sync dragRef + state together so handlers always read current value */
  const setDragVisual = useCallback((d: DragVisual | null) => {
    dragRef.current = d
    _setDrag(d)
  }, [])

  // ── Scroll viewport accessor ──
  const getViewport = useCallback(() => {
    return containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
  }, [])

  // ── Reference date: anchor for start_day/end_day → calendar date ──
  const referenceDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  // ─────────────────────────────────────────────────────────────────────────
  // Day / Month Computation
  // ─────────────────────────────────────────────────────────────────────────

  const days = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const start = new Date(today)
    start.setDate(start.getDate() - DAYS_BEFORE_TODAY + offset)

    return Array.from({ length: DAYS_TO_SHOW }, (_, i) => {
      const date = new Date(start)
      date.setDate(date.getDate() + i)
      date.setHours(0, 0, 0, 0)
      return {
        date,
        isToday: date.getTime() === today.getTime(),
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
        dayLetter: DAY_LETTERS[date.getDay()],
        dayNum: date.getDate(),
        isFirstOfMonth: date.getDate() === 1,
      }
    })
  }, [offset])

  const months = useMemo(() => {
    const result: { label: string; span: number }[] = []
    let cur = ''
    let count = 0
    for (let i = 0; i < days.length; i++) {
      const m = days[i].date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      if (m !== cur) {
        if (cur) result.push({ label: cur, span: count })
        cur = m
        count = 1
      } else {
        count++
      }
      if (i === days.length - 1) result.push({ label: cur, span: count })
    }
    return result
  }, [days])

  // ─────────────────────────────────────────────────────────────────────────
  // Position Computation
  // ─────────────────────────────────────────────────────────────────────────

  const viewStart = useMemo(() => days[0]?.date ?? new Date(), [days])
  const viewEnd = useMemo(() => {
    const d = new Date(days[days.length - 1]?.date ?? new Date())
    d.setDate(d.getDate() + 1)
    return d
  }, [days])

  const totalMs = viewEnd.getTime() - viewStart.getTime()
  const totalWidth = DAYS_TO_SHOW * DAY_WIDTH
  const msPerPx = totalMs / totalWidth

  // Keep msPerPx in a ref so the global mouseUp handler can read it
  const msPerPxRef = useRef(msPerPx)
  msPerPxRef.current = msPerPx

  /** Compute bar { left, width } from card dates. Returns null only if card has no dates at all. */
  const getTaskStyle = useCallback((card: Card): { left: number; width: number } | null => {
    let ts: Date, te: Date

    if (card.start_day != null && card.end_day != null) {
      ts = new Date(referenceDate)
      ts.setDate(ts.getDate() + card.start_day)
      te = new Date(referenceDate)
      te.setDate(te.getDate() + card.end_day)
    } else if (card.due_date) {
      te = new Date(card.due_date)
      ts = new Date(te)
      ts.setDate(ts.getDate() - 7)
    } else {
      return null // no date info → no bar
    }

    // Always compute position. Don't cull out-of-range bars — overflow-hidden clips them.
    const leftMs = ts.getTime() - viewStart.getTime()
    const spanMs = te.getTime() - ts.getTime()

    return {
      left: (leftMs / totalMs) * totalWidth,
      width: Math.max(DAY_WIDTH, (spanMs / totalMs) * totalWidth),
    }
  }, [referenceDate, viewStart, totalMs, totalWidth])

  // Keep in ref for the global handler
  const getTaskStyleRef = useRef(getTaskStyle)
  getTaskStyleRef.current = getTaskStyle

  const todayPos = useMemo(() => {
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    if (t < viewStart || t > viewEnd) return null
    return ((t.getTime() - viewStart.getTime()) / totalMs) * totalWidth
  }, [viewStart, viewEnd, totalMs, totalWidth])

  // ─────────────────────────────────────────────────────────────────────────
  // Scroll to today on mount
  // ─────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (scrolledRef.current) return
    const id = setTimeout(() => {
      const vp = getViewport()
      if (!vp) return
      vp.scrollLeft = Math.max(0, DAYS_BEFORE_TODAY * DAY_WIDTH - 200)
      scrolledRef.current = true
    }, 80)
    return () => clearTimeout(id)
  }, [getViewport])

  const scrollToToday = useCallback(() => {
    setOffset(0)
    setTimeout(() => {
      const vp = getViewport()
      if (vp) vp.scrollLeft = Math.max(0, DAYS_BEFORE_TODAY * DAY_WIDTH - 200)
    }, 80)
  }, [getViewport])

  // ─────────────────────────────────────────────────────────────────────────
  // Mouse-down Initiators
  // ─────────────────────────────────────────────────────────────────────────

  const handleBarMouseDown = useCallback((cardId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    pendingRef.current = { cardId, startX: e.clientX, startY: e.clientY }
  }, [])

  const handleGridMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-card-id]')) return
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

  // ─────────────────────────────────────────────────────────────────────────
  // Global mousemove / mouseup (attached once, use refs to avoid staleness)
  // ─────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    function onMove(e: MouseEvent) {
      // 1. Left-panel resize
      if (resizeRef.current) {
        const dx = e.clientX - resizeRef.current.startX
        setLeftWidth(Math.min(MAX_LEFT_WIDTH, Math.max(MIN_LEFT_WIDTH, resizeRef.current.startWidth + dx)))
        return
      }

      // 2. Pan (grab-to-scroll)
      if (panRef.current) {
        const vp = containerRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null
        if (vp) vp.scrollLeft = panRef.current.startScrollLeft - (e.clientX - panRef.current.startX)
        return
      }

      // 3. Pending bar drag → promote after threshold
      if (pendingRef.current && !dragRef.current) {
        const p = pendingRef.current
        const dx = e.clientX - p.startX
        const dy = e.clientY - p.startY
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return

        pendingRef.current = null

        const card = localCardsRef.current.find(c => c.id === p.cardId)
        if (!card) return
        const base = getTaskStyleRef.current(card)
        if (!base) return

        // Detect drag type from click position on the bar
        const el = containerRef.current?.querySelector(`[data-card-id="${p.cardId}"]`) as HTMLElement | null
        let type: DragVisual['type'] = 'move'
        if (el) {
          const r = el.getBoundingClientRect()
          const rx = p.startX - r.left
          if (rx < 8) type = 'resize-left'
          else if (rx > r.width - 8) type = 'resize-right'
        }

        setDragVisual({
          cardId: p.cardId,
          type,
          startX: p.startX,
          deltaX: dx,
          originalStartDay: card.start_day ?? 0,
          originalEndDay: card.end_day ?? 7,
        })
        return
      }

      // 4. Active drag → update visual deltaX
      if (dragRef.current) {
        const d = dragRef.current
        setDragVisual({ ...d, deltaX: e.clientX - d.startX })
      }
    }

    function onUp() {
      // Resize end
      if (resizeRef.current) {
        resizeRef.current = null
        setIsResizing(false)
        return
      }

      // Pan end
      if (panRef.current) {
        panRef.current = null
        setIsPanning(false)
        return
      }

      // Drag end → optimistically update local cards, then persist to backend
      const d = dragRef.current
      if (d) {
        const deltaDays = Math.round((d.deltaX * msPerPxRef.current) / TIME.ONE_DAY_MS)

        if (deltaDays !== 0) {
          const updates: Partial<Card> = {}
          if (d.type === 'move') {
            updates.start_day = d.originalStartDay + deltaDays
            updates.end_day = d.originalEndDay + deltaDays
          } else if (d.type === 'resize-left') {
            updates.start_day = Math.min(d.originalStartDay + deltaDays, d.originalEndDay - 1)
          } else {
            updates.end_day = Math.max(d.originalEndDay + deltaDays, d.originalStartDay + 1)
          }

          // Optimistic update — bar stays at new position immediately
          setLocalCards(prev => prev.map(c => c.id === d.cardId ? { ...c, ...updates } : c))
          onCardUpdateRef.current?.(d.cardId, updates)
        }

        setDragVisual(null)
        return
      }

      // Pending click (mousedown without threshold → treat as click)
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
  }, [setDragVisual]) // setDragVisual is stable (useCallback with [])

  // ── Card update (for left panel property edits) ──
  const handleCardUpdate = useCallback((cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
    onCardUpdateProp?.(cardId, updates)
  }, [onCardUpdateProp])

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  const isInteracting = !!dragVisual || isPanning || isResizing
  const cursor = isResizing
    ? 'col-resize'
    : isPanning
      ? 'grabbing'
      : dragVisual
        ? (dragVisual.type === 'move' ? 'grabbing' : 'ew-resize')
        : undefined

  return (
    <div
      ref={containerRef}
      className={cn('h-full flex flex-col bg-background', isInteracting && 'select-none')}
      style={{ cursor }}
    >
      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setOffset(o => o - 30)}>
            <ChevronLeftIcon size={14} />
          </Button>
          <Button variant="ghost" size="sm" className="text-xs h-7 px-2" onClick={scrollToToday}>
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setOffset(o => o + 30)}>
            <ChevronRightIcon size={14} />
          </Button>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{localCards.length} tasks</span>
          {dragVisual && (
            <span className="text-primary font-medium">
              {dragVisual.type === 'move' ? 'Moving…' : 'Resizing…'}
            </span>
          )}
        </div>
      </div>

      {/* ── Scrollable Content ── */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="flex">
          {/* ── Left Panel (sticky) ── */}
          <div
            className="flex-shrink-0 bg-background sticky left-0 z-20 relative"
            style={{ width: leftWidth }}
          >
            {/* Sticky header */}
            <div
              className="sticky top-0 z-20 border-b border-border border-r border-r-border bg-card flex items-end px-4 pb-1.5"
              style={{ height: HEADER_HEIGHT }}
            >
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Tasks</span>
            </div>

            {/* Phase groups */}
            <div className="border-r border-border">
              {phases.map(phase => {
                const phaseCards = localCards.filter(c => c.phase_id === phase.id)
                const progress = calculateProgress(phaseCards)
                const colorClass = getProgressColorClass(progress)

                return (
                  <div key={phase.id}>
                    <div
                      style={{ height: ROW_HEIGHT }}
                      className="flex items-center gap-2 px-4 border-b border-border bg-card"
                    >
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: phase.color }} />
                      <span className={cn('text-xs font-medium truncate', colorClass)}>{phase.name}</span>
                      <span className="text-[10px] text-muted-foreground ml-auto flex-shrink-0">{phaseCards.length}</span>
                    </div>

                    {phaseCards.map(card => (
                      <LeftTaskRow
                        key={card.id}
                        card={card}
                        onClick={() => !dragVisual && onCardClick(card.id)}
                        onUpdate={updates => handleCardUpdate(card.id, updates)}
                        isActive={dragVisual?.cardId === card.id}
                        properties={properties}
                        collaborators={collaborators}
                      />
                    ))}
                  </div>
                )
              })}
            </div>

            {/* Resize divider */}
            <div
              className={cn(
                'absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-30 transition-colors',
                'hover:bg-primary/40',
                isResizing && 'bg-primary/40',
              )}
              onMouseDown={handleDividerMouseDown}
            />
          </div>

          {/* ── Right Panel: Day Grid ── */}
          <div
            className="flex-1 relative"
            style={{ minWidth: totalWidth, cursor: isPanning ? 'grabbing' : 'grab' }}
            onMouseDown={handleGridMouseDown}
          >
            {/* Sticky header block */}
            <div className="sticky top-0 z-10">
              {/* Month row */}
              <div className="flex border-b border-border/50 bg-card" style={{ height: 24 }}>
                {months.map((m, i) => (
                  <div
                    key={i}
                    style={{ width: m.span * DAY_WIDTH }}
                    className="flex items-center px-2 text-[10px] font-medium text-foreground border-r border-border/30 last:border-r-0 truncate"
                  >
                    {m.label}
                  </div>
                ))}
              </div>

              {/* Day row */}
              <div className="flex border-b border-border bg-card" style={{ height: 28 }}>
                {days.map((day, i) => (
                  <div
                    key={i}
                    style={{ width: DAY_WIDTH }}
                    className={cn(
                      'flex flex-col items-center justify-center border-r border-border/20 last:border-r-0',
                      day.isWeekend && 'bg-muted/40',
                      day.isToday && 'bg-primary/15',
                      day.isFirstOfMonth && 'border-l border-l-border/60',
                    )}
                  >
                    <span className={cn(
                      'text-[8px] leading-none',
                      day.isToday ? 'text-primary font-semibold' : day.isWeekend ? 'text-muted-foreground/50' : 'text-muted-foreground/70',
                    )}>
                      {day.dayLetter}
                    </span>
                    <span className={cn(
                      'text-[10px] leading-none mt-0.5',
                      day.isToday ? 'text-primary font-bold' : day.isWeekend ? 'text-muted-foreground/50' : 'text-muted-foreground',
                    )}>
                      {day.dayNum}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Grid body — no overflow-hidden so bars stay visible during drag */}
            <div className="relative">
              {/* Today line */}
              {todayPos !== null && (
                <div
                  className="absolute top-0 bottom-0 w-px bg-primary/60 z-[5] pointer-events-none"
                  style={{ left: todayPos }}
                />
              )}

              {phases.map(phase => {
                const phaseCards = localCards.filter(c => c.phase_id === phase.id)
                return (
                  <div key={phase.id}>
                    {/* Phase header background */}
                    <div style={{ height: ROW_HEIGHT }} className="flex border-b border-border">
                      {days.map((day, i) => (
                        <div
                          key={i}
                          style={{ width: DAY_WIDTH }}
                          className={cn(
                            'border-r border-border/10',
                            day.isWeekend && 'bg-muted/20',
                            day.isFirstOfMonth && 'border-l border-l-border/30',
                          )}
                        />
                      ))}
                    </div>

                    {/* Task rows */}
                    {phaseCards.map(card => {
                      const base = getTaskStyle(card)

                      // Apply visual drag offset if this card is being dragged
                      let barLeft = base?.left ?? 0
                      let barWidth = base?.width ?? 0
                      const isDragging = dragVisual?.cardId === card.id

                      if (base && isDragging && dragVisual) {
                        const adjusted = applyDragOffset(base, dragVisual)
                        barLeft = adjusted.left
                        barWidth = adjusted.width
                      }

                      return (
                        <div
                          key={card.id}
                          style={{ height: ROW_HEIGHT }}
                          className="flex relative border-b border-border/30"
                        >
                          {days.map((day, i) => (
                            <div
                              key={i}
                              style={{ width: DAY_WIDTH }}
                              className={cn(
                                'border-r border-border/5',
                                day.isWeekend && 'bg-muted/10',
                                day.isFirstOfMonth && 'border-l border-l-border/20',
                              )}
                            />
                          ))}

                          {base && (
                            <TaskBar
                              card={card}
                              phaseColor={phase.color}
                              left={barLeft}
                              width={barWidth}
                              isDragging={!!isDragging}
                              onMouseDown={e => handleBarMouseDown(card.id, e)}
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}
