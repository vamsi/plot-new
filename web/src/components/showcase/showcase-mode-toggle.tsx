// =============================================================================
// SHOWCASE MODE TOGGLE
// Sticky bar toggling between Showcase and View modes
// =============================================================================

import { SparkIcon, BoardIcon, ListIcon, CalendarIcon, TimelineIcon, GridIcon } from '@/components/icons'
import { FileText } from 'lucide-react'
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
}

// =============================================================================
// PROPS
// =============================================================================

interface ShowcaseModeToggleProps {
  mode: 'showcase' | 'views'
  views: SharedView[]
  activeViewId: string | null
  hasOverview: boolean
  isOverviewActive: boolean
  onShowcase: () => void
  onOverview: () => void
  onViewSelect: (viewId: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ShowcaseModeToggle({
  mode,
  views,
  activeViewId,
  hasOverview,
  isOverviewActive,
  onShowcase,
  onOverview,
  onViewSelect,
}: ShowcaseModeToggleProps) {
  return (
    <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="max-w-4xl mx-auto px-5 py-1.5 flex items-center gap-1 overflow-x-auto">
        {/* Showcase tab */}
        <button
          onClick={onShowcase}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
            mode === 'showcase'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
          )}
        >
          <SparkIcon size={14} />
          Showcase
        </button>

        {/* Divider */}
        <div className="w-px h-5 bg-border mx-1" />

        {/* Overview tab */}
        {hasOverview && (
          <button
            onClick={onOverview}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
              mode === 'views' && isOverviewActive
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
            )}
          >
            <FileText size={14} />
            Overview
          </button>
        )}

        {/* View tabs */}
        {views.map(view => {
          const Icon = LAYOUT_ICONS[view.layout] || BoardIcon
          const isActive = mode === 'views' && activeViewId === view.id && !isOverviewActive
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
