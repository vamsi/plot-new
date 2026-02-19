// =============================================================================
// TIMELINE HEADER — Sticky header rows (zoom-aware)
// =============================================================================

import { cn } from '@/lib/utils'
import type { DayInfo, HeaderSpan, ZoomLevel } from './timeline-types'

interface TimelineHeaderProps {
  days: DayInfo[]
  zoom: ZoomLevel
  dayWidth: number
  topSpans: HeaderSpan[]
  bottomSpans: HeaderSpan[]
}

export function TimelineHeader({ days, zoom, dayWidth, topSpans, bottomSpans }: TimelineHeaderProps) {
  return (
    <div className="sticky top-0 z-10">
      {/* Top row — coarse grouping */}
      <div className="flex border-b border-border/50 bg-card" style={{ height: 24 }}>
        {topSpans.map((span, i) => (
          <div
            key={i}
            style={{ width: span.days * dayWidth }}
            className="flex items-center px-2 text-[10px] font-medium text-foreground border-r border-border/30 last:border-r-0 truncate"
          >
            {span.label}
          </div>
        ))}
      </div>

      {/* Bottom row — fine grouping */}
      <div className="flex border-b border-border bg-card" style={{ height: 28 }}>
        {zoom === 'week' ? (
          /* Week zoom: individual day cells with letter + number */
          days.map((day, i) => (
            <div
              key={i}
              style={{ width: dayWidth }}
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
          ))
        ) : (
          /* Other zooms: span-based bottom row */
          bottomSpans.map((span, i) => {
            const w = span.days * dayWidth
            const fontSize = zoom === 'month' ? 'text-[9px]' : zoom === 'quarter' ? 'text-[9px]' : 'text-[8px]'
            return (
              <div
                key={i}
                style={{ width: w }}
                className={cn(
                  'flex items-center justify-center border-r border-border/20 last:border-r-0 truncate',
                  fontSize, 'text-muted-foreground',
                )}
              >
                {/* Only show label if there's enough room */}
                {w > 20 && span.label}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
