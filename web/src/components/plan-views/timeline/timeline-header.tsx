// =============================================================================
// TIMELINE HEADER — Sticky month + day header rows
// =============================================================================

import { cn } from '@/lib/utils'
import type { DayInfo, MonthSpan } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'

interface TimelineHeaderProps {
  days: DayInfo[]
  months: MonthSpan[]
}

export function TimelineHeader({ days, months }: TimelineHeaderProps) {
  const { dayWidth } = TIMELINE_CONFIG

  return (
    <div className="sticky top-0 z-10">
      {/* Month row */}
      <div className="flex border-b border-border/50 bg-card" style={{ height: 24 }}>
        {months.map((m, i) => (
          <div
            key={i}
            style={{ width: m.span * dayWidth }}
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
        ))}
      </div>
    </div>
  )
}
