// =============================================================================
// TIMELINE GRID — Day columns, today line, and task bars (zoom-aware)
// =============================================================================

import { cn } from '@/lib/utils'
import type { Card, Phase } from '@/types'
import type { DayInfo, DragState, ZoomLevel } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import { cardToDayRange, dayRangeToPixels } from './timeline-utils'
import type { MonthDivider } from './timeline-utils'
import { TimelineBar } from './timeline-bar'

interface TimelineGridProps {
  phases: Phase[]
  localCards: Card[]
  days: DayInfo[]
  anchor: Date
  viewStartDay: number
  dragState: DragState | null
  todayPos: number | null
  onBarMouseDown: (cardId: string, e: React.MouseEvent) => void
  zoom: ZoomLevel
  dayWidth: number
  monthDividers: MonthDivider[]
}

/** Whether this zoom uses per-cell rendering vs absolute dividers. */
function useCellGrid(zoom: ZoomLevel): boolean {
  return zoom === 'week' || zoom === 'month'
}

export function TimelineGrid({
  phases,
  localCards,
  days,
  anchor,
  viewStartDay,
  dragState,
  todayPos,
  onBarMouseDown,
  zoom,
  dayWidth,
  monthDividers,
}: TimelineGridProps) {
  const { rowHeight } = TIMELINE_CONFIG
  const cellGrid = useCellGrid(zoom)
  const totalWidth = days.length * dayWidth

  return (
    <div className="relative">
      {/* Today line */}
      {todayPos !== null && (
        <div
          className="absolute top-0 bottom-0 w-px bg-primary/60 z-[5] pointer-events-none"
          style={{ left: todayPos }}
        />
      )}

      {/* Month divider lines (quarter/year zoom only) */}
      {!cellGrid && monthDividers.map((d, i) => (
        <div
          key={i}
          className="absolute top-0 bottom-0 w-px bg-border/30 pointer-events-none"
          style={{ left: d.px }}
        />
      ))}

      {phases.map(phase => {
        const phaseCards = localCards.filter(c => c.phase_id === phase.id)
        return (
          <div key={phase.id}>
            {/* Phase header background */}
            <div style={{ height: rowHeight, width: totalWidth }} className="border-b border-border">
              {cellGrid ? (
                <div className="flex h-full">
                  {days.map((day, i) => (
                    <div
                      key={i}
                      style={{ width: dayWidth }}
                      className={cn(
                        'border-r border-border/10',
                        day.isWeekend && 'bg-muted/20',
                        day.isFirstOfMonth && 'border-l border-l-border/30',
                      )}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            {/* Task rows */}
            {phaseCards.map(card => {
              const range = cardToDayRange(card, anchor)
              if (!range) {
                return (
                  <div
                    key={card.id}
                    style={{ height: rowHeight, width: totalWidth }}
                    className="relative border-b border-border/30"
                  >
                    {cellGrid && (
                      <div className="flex h-full">
                        {days.map((day, i) => (
                          <div
                            key={i}
                            style={{ width: dayWidth }}
                            className={cn(
                              'border-r border-border/5',
                              day.isWeekend && 'bg-muted/10',
                              day.isFirstOfMonth && 'border-l border-l-border/20',
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )
              }

              // Compute pixel position
              let { left, width } = dayRangeToPixels(range, viewStartDay, dayWidth)

              // Apply drag offset if this card is being dragged
              const isDragging = dragState?.cardId === card.id
              if (isDragging && dragState) {
                const delta = dragState.deltaDays
                if (dragState.type === 'move') {
                  left += delta * dayWidth
                } else if (dragState.type === 'resize-left') {
                  const shift = Math.min(delta, range.endDay - range.startDay - 1)
                  left += shift * dayWidth
                  width = Math.max(dayWidth, width - shift * dayWidth)
                } else {
                  // resize-right
                  const extra = Math.max(delta, -(range.endDay - range.startDay - 1))
                  width = Math.max(dayWidth, width + extra * dayWidth)
                }
              }

              return (
                <div
                  key={card.id}
                  style={{ height: rowHeight, width: totalWidth }}
                  className="relative border-b border-border/30"
                >
                  {cellGrid && (
                    <div className="flex h-full">
                      {days.map((day, i) => (
                        <div
                          key={i}
                          style={{ width: dayWidth }}
                          className={cn(
                            'border-r border-border/5',
                            day.isWeekend && 'bg-muted/10',
                            day.isFirstOfMonth && 'border-l border-l-border/20',
                          )}
                        />
                      ))}
                    </div>
                  )}

                  <TimelineBar
                    card={card}
                    phaseColor={phase.color}
                    left={left}
                    width={width}
                    isDragging={!!isDragging}
                    onMouseDown={e => onBarMouseDown(card.id, e)}
                    dayWidth={dayWidth}
                  />
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
