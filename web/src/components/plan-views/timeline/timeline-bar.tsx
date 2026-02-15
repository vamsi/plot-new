// =============================================================================
// TIMELINE BAR — Individual task bar with resize handles
// =============================================================================

import { cn } from '@/lib/utils'
import type { Card } from '@/types'
import { TIMELINE_CONFIG } from './timeline-types'

interface TimelineBarProps {
  card: Card
  phaseColor: string
  left: number
  width: number
  isDragging: boolean
  onMouseDown: (e: React.MouseEvent) => void
}

export function TimelineBar({ card, phaseColor, left, width, isDragging, onMouseDown }: TimelineBarProps) {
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
      style={{
        left,
        width: Math.max(TIMELINE_CONFIG.dayWidth, width),
        backgroundColor: bgColor,
      }}
      onMouseDown={onMouseDown}
    >
      {/* Left resize handle */}
      <div className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-l-sm" />
      {/* Content */}
      <div className="h-full flex items-center px-2 overflow-hidden pointer-events-none">
        <span className="text-[10px] text-white truncate font-medium">{card.title}</span>
      </div>
      {/* Right resize handle */}
      <div className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100 bg-white/20 rounded-r-sm" />
    </div>
  )
}
