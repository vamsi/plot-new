// =============================================================================
// TIMELINE VIEW
// Gantt-style timeline with resizable and draggable task bars.
// =============================================================================

import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { TIMELINE_VIEW, TIME } from '@/constants'
import type { Card } from '@/types'
import type { Phase } from '@/data'

import { type LayoutProps, calculateProgress, getProgressColorClass } from './shared'

// =============================================================================
// TYPES
// =============================================================================

interface DragState {
  cardId: string
  type: 'move' | 'resize-left' | 'resize-right'
  startX: number
  originalLeft: number
  originalWidth: number
  originalStartDay: number
  originalEndDay: number
}

// =============================================================================
// RESIZABLE TASK BAR
// Draggable and resizable bar representing a task on the timeline
// =============================================================================

interface TaskBarProps {
  card: Card
  phase: Phase
  style: { left: number; width: number }
  onCardClick: () => void
  onDragStart: (type: DragState['type'], e: React.MouseEvent) => void
  isDragging: boolean
}

function ResizableTaskBar({ card, phase, style, onCardClick, onDragStart, isDragging }: TaskBarProps) {
  const isDone = card.status === 'done'
  const isInProgress = card.status === 'in_progress'
  const isBlocked = card.status === 'blocked'

  const bgColor = isDone
    ? 'hsl(var(--muted-foreground))'
    : isBlocked
      ? 'hsl(var(--status-blocked))'
      : isInProgress
        ? phase.color
        : `${phase.color}80`

  return (
    <div
      className={cn(
        'absolute top-1/2 -translate-y-1/2 h-5 rounded cursor-grab transition-all group',
        'hover:brightness-110 hover:shadow-sm',
        isDone && 'opacity-40',
        isDragging && 'cursor-grabbing opacity-80 shadow-lg z-20'
      )}
      style={{
        left: style.left,
        width: style.width,
        backgroundColor: bgColor,
      }}
      onMouseDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        const x = e.clientX - rect.left

        if (x < 8) {
          onDragStart('resize-left', e)
        } else if (x > rect.width - 8) {
          onDragStart('resize-right', e)
        } else {
          onDragStart('move', e)
        }
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (!isDragging) onCardClick()
      }}
    >
      {/* Left resize handle */}
      <div
        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-white/20 rounded-l"
        onMouseDown={(e) => {
          e.stopPropagation()
          onDragStart('resize-left', e)
        }}
      />

      {/* Content */}
      <div className="h-full flex items-center px-2 overflow-hidden">
        <span className="text-[10px] text-white truncate font-medium">{card.title}</span>
      </div>

      {/* Right resize handle */}
      <div
        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-white/20 rounded-r"
        onMouseDown={(e) => {
          e.stopPropagation()
          onDragStart('resize-right', e)
        }}
      />
    </div>
  )
}

// =============================================================================
// TIMELINE VIEW (Main Export)
// =============================================================================

export function TimelineView({ phases, cards, onCardClick }: LayoutProps) {
  const [offset, setOffset] = useState(0)
  const [localCards, setLocalCards] = useState(cards)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const weeksToShow = 16

  // Sync with parent when cards change
  useEffect(() => {
    setLocalCards(cards)
  }, [cards])

  // Reference date (plan start) - 30 days ago
  const referenceDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d
  }, [])

  // ─────────────────────────────────────────────────────────────────────────────
  // Week/Month Computation
  // ─────────────────────────────────────────────────────────────────────────────

  const weeks = useMemo(() => {
    const result: { date: Date; label: string; isToday: boolean }[] = []
    const today = new Date()
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - startDate.getDay() + offset * 7)

    for (let i = 0; i < weeksToShow; i++) {
      const date = new Date(startDate)
      date.setDate(date.getDate() + i * 7)
      const isToday = date <= today && new Date(date.getTime() + TIME.ONE_WEEK_MS) > today
      result.push({
        date,
        label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday,
      })
    }
    return result
  }, [offset])

  const months = useMemo(() => {
    const result: { month: string; span: number }[] = []
    let currentMonth = ''
    let count = 0

    weeks.forEach((week, idx) => {
      const month = week.date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      if (month !== currentMonth) {
        if (currentMonth) result.push({ month: currentMonth, span: count })
        currentMonth = month
        count = 1
      } else {
        count++
      }
      if (idx === weeks.length - 1) result.push({ month: currentMonth, span: count })
    })
    return result
  }, [weeks])

  // ─────────────────────────────────────────────────────────────────────────────
  // View Bounds & Positioning
  // ─────────────────────────────────────────────────────────────────────────────

  const viewStartDate = useMemo(() => weeks[0]?.date || new Date(), [weeks])
  const viewEndDate = useMemo(() => {
    const d = new Date(weeks[weeks.length - 1]?.date || new Date())
    d.setDate(d.getDate() + 7)
    return d
  }, [weeks])

  const totalMs = viewEndDate.getTime() - viewStartDate.getTime()
  const totalWidth = weeksToShow * TIMELINE_VIEW.CELL_WIDTH
  const msPerPixel = totalMs / totalWidth

  const getTaskStyle = useCallback((card: Card) => {
    let taskStartDate: Date
    let taskEndDate: Date

    if (card.start_day !== undefined && card.end_day !== undefined) {
      taskStartDate = new Date(referenceDate)
      taskStartDate.setDate(taskStartDate.getDate() + card.start_day)

      taskEndDate = new Date(referenceDate)
      taskEndDate.setDate(taskEndDate.getDate() + card.end_day)
    } else if (card.due_date) {
      taskEndDate = new Date(card.due_date)
      taskStartDate = new Date(taskEndDate)
      taskStartDate.setDate(taskStartDate.getDate() - 7)
    } else {
      return null
    }

    // Check if task is within view range
    if (taskEndDate.getTime() < viewStartDate.getTime() || taskStartDate.getTime() > viewEndDate.getTime()) {
      return null
    }

    const leftMs = Math.max(0, taskStartDate.getTime() - viewStartDate.getTime())
    const rightMs = Math.min(totalMs, taskEndDate.getTime() - viewStartDate.getTime())

    const left = (leftMs / totalMs) * totalWidth
    const width = Math.max(40, ((rightMs - leftMs) / totalMs) * totalWidth)

    return { left, width }
  }, [referenceDate, viewStartDate, viewEndDate, totalMs, totalWidth])

  const todayPosition = useMemo(() => {
    const today = new Date()
    if (today < viewStartDate || today > viewEndDate) return null
    return ((today.getTime() - viewStartDate.getTime()) / totalMs) * totalWidth
  }, [viewStartDate, viewEndDate, totalMs, totalWidth])

  // ─────────────────────────────────────────────────────────────────────────────
  // Drag Handlers
  // ─────────────────────────────────────────────────────────────────────────────

  const handleDragStart = useCallback((cardId: string, type: DragState['type'], e: React.MouseEvent) => {
    e.preventDefault()
    const card = localCards.find(c => c.id === cardId)
    if (!card) return

    const style = getTaskStyle(card)
    if (!style) return

    setDragState({
      cardId,
      type,
      startX: e.clientX,
      originalLeft: style.left,
      originalWidth: style.width,
      originalStartDay: card.start_day ?? 0,
      originalEndDay: card.end_day ?? 7,
    })
  }, [localCards, getTaskStyle])

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!dragState) return

    const deltaX = e.clientX - dragState.startX
    const deltaDays = Math.round((deltaX * msPerPixel) / TIME.ONE_DAY_MS)

    setLocalCards(prev => prev.map(card => {
      if (card.id !== dragState.cardId) return card

      let newStartDay = dragState.originalStartDay
      let newEndDay = dragState.originalEndDay

      if (dragState.type === 'move') {
        newStartDay = dragState.originalStartDay + deltaDays
        newEndDay = dragState.originalEndDay + deltaDays
      } else if (dragState.type === 'resize-left') {
        newStartDay = Math.min(dragState.originalStartDay + deltaDays, dragState.originalEndDay - 1)
      } else if (dragState.type === 'resize-right') {
        newEndDay = Math.max(dragState.originalEndDay + deltaDays, dragState.originalStartDay + 1)
      }

      return { ...card, start_day: newStartDay, end_day: newEndDay }
    }))
  }, [dragState, msPerPixel])

  const handleMouseUp = useCallback(() => {
    if (dragState) {
      setDragState(null)
    }
  }, [dragState])

  useEffect(() => {
    if (!dragState) return

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [dragState, handleMouseMove, handleMouseUp])

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div
      ref={containerRef}
      className="h-full flex flex-col bg-background"
      style={{ cursor: dragState ? (dragState.type === 'move' ? 'grabbing' : 'ew-resize') : undefined }}
    >
      {/* Controls */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setOffset((o) => o - 4)}>
            <ChevronLeftIcon size={14} />
          </Button>
          <Button variant="ghost" size="sm" className="text-xs h-7 px-2" onClick={() => setOffset(0)}>
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setOffset((o) => o + 4)}>
            <ChevronRightIcon size={14} />
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{localCards.length} tasks</span>
          {dragState && (
            <span className="text-xs text-primary">
              {dragState.type === 'move' ? 'Moving...' : 'Resizing...'}
            </span>
          )}
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="flex">
          {/* Left Panel - Phase/Task Names */}
          <div className="w-56 flex-shrink-0 border-r border-border bg-background sticky left-0 z-20">
            {/* Header spacer */}
            <div style={{ height: TIMELINE_VIEW.HEADER_HEIGHT }} className="border-b border-border bg-card" />

            {/* Phase rows */}
            {phases.map((phase) => {
              const phaseCards = localCards.filter((c) => c.phase === phase.id)
              const progress = calculateProgress(phaseCards)
              const colorClass = getProgressColorClass(progress)

              return (
                <div key={phase.id}>
                  {/* Phase name row */}
                  <div
                    style={{ height: TIMELINE_VIEW.ROW_HEIGHT }}
                    className="flex items-center gap-2 px-4 border-b border-border bg-card"
                  >
                    <span className={cn('text-xs font-medium truncate', colorClass)}>{phase.name}</span>
                    <span className="text-[10px] text-muted-foreground ml-auto">{phaseCards.length}</span>
                  </div>

                  {/* Task rows */}
                  {phaseCards.map((card) => {
                    const isDone = card.status === 'done'
                    return (
                      <div
                        key={card.id}
                        style={{ height: TIMELINE_VIEW.ROW_HEIGHT }}
                        onClick={() => !dragState && onCardClick(card.id)}
                        className={cn(
                          'flex items-center px-4 border-b border-border/30 hover:bg-card-hover cursor-pointer group',
                          dragState?.cardId === card.id && 'bg-primary/5'
                        )}
                      >
                        <span
                          className={cn(
                            'text-xs truncate transition-colors',
                            isDone ? 'text-muted-foreground line-through' : 'text-muted-foreground group-hover:text-foreground'
                          )}
                        >
                          {card.title}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          {/* Right Panel - Timeline Grid */}
          <div className="flex-1 relative" style={{ minWidth: weeksToShow * TIMELINE_VIEW.CELL_WIDTH }}>
            {/* Month header */}
            <div className="flex border-b border-border bg-card" style={{ height: TIMELINE_VIEW.HEADER_HEIGHT / 2 }}>
              {months.map((m, i) => (
                <div
                  key={i}
                  style={{ width: m.span * TIMELINE_VIEW.CELL_WIDTH }}
                  className="flex items-center justify-center text-[10px] font-medium text-foreground border-r border-border/50 last:border-r-0"
                >
                  {m.month}
                </div>
              ))}
            </div>

            {/* Week header */}
            <div className="flex border-b border-border bg-card" style={{ height: TIMELINE_VIEW.HEADER_HEIGHT / 2 }}>
              {weeks.map((week, i) => (
                <div
                  key={i}
                  style={{ width: TIMELINE_VIEW.CELL_WIDTH }}
                  className={cn(
                    'flex items-center justify-center text-[10px] text-muted-foreground border-r border-border/30 last:border-r-0',
                    week.isToday && 'bg-primary/10 text-primary font-medium'
                  )}
                >
                  {week.date.getDate()}
                </div>
              ))}
            </div>

            {/* Grid + Tasks */}
            <div className="relative">
              {/* Today line */}
              {todayPosition !== null && (
                <div className="absolute top-0 bottom-0 w-px bg-primary z-10" style={{ left: todayPosition }} />
              )}

              {/* Phase rows with tasks */}
              {phases.map((phase) => {
                const phaseCards = localCards.filter((c) => c.phase === phase.id)
                return (
                  <div key={phase.id}>
                    {/* Phase header row */}
                    <div style={{ height: TIMELINE_VIEW.ROW_HEIGHT }} className="flex border-b border-border bg-card/50">
                      {weeks.map((_, i) => (
                        <div key={i} style={{ width: TIMELINE_VIEW.CELL_WIDTH }} className="border-r border-border/20 last:border-r-0" />
                      ))}
                    </div>

                    {/* Task rows */}
                    {phaseCards.map((card) => {
                      const style = getTaskStyle(card)

                      return (
                        <div
                          key={card.id}
                          style={{ height: TIMELINE_VIEW.ROW_HEIGHT }}
                          className="flex relative border-b border-border/30"
                        >
                          {/* Grid cells */}
                          {weeks.map((_, i) => (
                            <div key={i} style={{ width: TIMELINE_VIEW.CELL_WIDTH }} className="border-r border-border/10 last:border-r-0" />
                          ))}

                          {/* Task bar */}
                          {style && (
                            <ResizableTaskBar
                              card={card}
                              phase={phase}
                              style={style}
                              onCardClick={() => onCardClick(card.id)}
                              onDragStart={(type, e) => handleDragStart(card.id, type, e)}
                              isDragging={dragState?.cardId === card.id}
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
