// =============================================================================
// OUTLINE MODE TOGGLE
// Sticky bar toggling between Outline and View modes
// =============================================================================

import { SparkIcon, BoardIcon, ListIcon, CalendarIcon, TimelineIcon, GridIcon, GraphIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { SharedView, LayoutType } from '@/types'

// =============================================================================
// LAYOUT ICON MAP
// =============================================================================

const LAYOUT_ICONS: Record<LayoutType, typeof BoardIcon> = {
  board: BoardIcon,
  list: ListIcon,
  calendar: CalendarIcon,
  timeline: TimelineIcon,
  grid: GridIcon,
  graph: GraphIcon,
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineModeToggleProps {
  mode: 'outline' | 'views'
  views: SharedView[]
  activeViewId: string | null
  onOutline: () => void
  onViewSelect: (viewId: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineModeToggle({
  mode,
  views,
  activeViewId,
  onOutline,
  onViewSelect,
}: OutlineModeToggleProps) {
  return (
    <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="page-container py-1.5 flex items-center gap-1 overflow-x-auto">
        {/* Outline tab */}
        <button
          onClick={onOutline}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
            mode === 'outline'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
          )}
        >
          <SparkIcon size={14} />
          Outline
        </button>

        {/* Divider */}
        {views.length > 0 && <div className="w-px h-5 bg-border mx-1" />}

        {/* View tabs */}
        {views.map(view => {
          const Icon = LAYOUT_ICONS[view.layout] || BoardIcon
          const isActive = mode === 'views' && activeViewId === view.id
          return (
            <button
              key={view.id}
              onClick={() => onViewSelect(view.id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
              )}
            >
              <Icon size={14} />
              {view.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
