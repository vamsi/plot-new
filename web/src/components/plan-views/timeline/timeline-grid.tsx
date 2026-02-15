// =============================================================================
// TIMELINE GRID — Day columns, today line, and task bars
// =============================================================================

import { cn } from '@/lib/utils'
import type { Card, Phase } from '@/types'
import type { DayInfo, DragState } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import { cardToDayRange, dayRangeToPixels } from './timeline-utils'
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
}: TimelineGridProps) {
  const { dayWidth, rowHeight } = TIMELINE_CONFIG

  return (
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
            <div style={{ height: rowHeight }} className="flex border-b border-border">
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

            {/* Task rows */}
            {phaseCards.map(card => {
              const range = cardToDayRange(card, anchor)
              if (!range) {
                // No date info — render empty row with grid lines
                return (
                  <div
                    key={card.id}
                    style={{ height: rowHeight }}
                    className="flex relative border-b border-border/30"
                  >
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
                  style={{ height: rowHeight }}
                  className="flex relative border-b border-border/30"
                >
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

                  <TimelineBar
                    card={card}
                    phaseColor={phase.color}
                    left={left}
                    width={width}
                    isDragging={!!isDragging}
                    onMouseDown={e => onBarMouseDown(card.id, e)}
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
