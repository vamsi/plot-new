// =============================================================================
// PLAN HEADER COMPONENT
// Top header bar for the plan workspace
// =============================================================================

import { memo } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Logo, SparkIcon, ShareIcon, ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Star } from 'lucide-react'

// =============================================================================
// PROPS
// =============================================================================

interface PlanHeaderProps {
  planName: string
  tasksComplete: number
  totalTasks: number
  showInsights: boolean
  showAgent: boolean
  isFavorite: boolean
  onLogoClick: () => void
  onInsightsToggle: () => void
  onAgentToggle: () => void
  onFavoriteToggle: () => void
  onShare?: () => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export const PlanHeader = memo(function PlanHeader({
  planName,
  tasksComplete,
  totalTasks,
  showInsights,
  showAgent,
  isFavorite,
  onLogoClick,
  onInsightsToggle,
  onAgentToggle,
  onFavoriteToggle,
  onShare,
}: PlanHeaderProps) {
  return (
    <header className="h-14 border-b border-border flex items-center px-5 gap-4 flex-shrink-0" role="banner">
      <button
        onClick={onLogoClick}
        className="flex items-center gap-2.5 hover:opacity-80 transition-opacity"
        aria-label="Go to home"
      >
        <Logo size={22} />
        <span className="text-sm font-semibold text-foreground">Plane</span>
      </button>

      {/* Agent toggle (left side, after logo) */}
      <Button
        variant={showAgent ? 'secondary' : 'ghost'}
        size="sm"
        className="gap-2"
        onClick={onAgentToggle}
        aria-pressed={showAgent}
        aria-label={showAgent ? 'Hide AI agent panel' : 'Show AI agent panel'}
      >
        {showAgent ? <ChevronLeftIcon size={12} aria-hidden="true" /> : <ChevronRightIcon size={12} aria-hidden="true" />}
        <SparkIcon size={14} aria-hidden="true" />
        Agent
      </Button>

      <div className="w-px h-6 bg-border" aria-hidden="true" />

      <div className="flex items-center gap-3 flex-1 min-w-0">
        <h1 className="text-sm font-medium text-foreground truncate">{planName}</h1>
        <button
          onClick={onFavoriteToggle}
          className="flex-shrink-0 p-1 rounded-md hover:bg-accent transition-colors"
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        >
          <Star
            className={cn(
              'w-4 h-4 transition-colors',
              isFavorite
                ? 'fill-yellow-400 text-yellow-400'
                : 'text-muted-foreground hover:text-foreground'
            )}
          />
        </button>
        <Badge variant="muted" aria-label={`${tasksComplete} of ${totalTasks} tasks complete`}>
          {tasksComplete}/{totalTasks}
        </Badge>
      </div>

      <nav className="flex items-center gap-2" aria-label="Plan controls">
        <Button
          variant={showInsights ? 'secondary' : 'ghost'}
          size="sm"
          className="gap-2"
          onClick={onInsightsToggle}
          aria-pressed={showInsights}
          aria-label={showInsights ? 'Hide insights panel' : 'Show insights panel'}
        >
          <SparkIcon size={14} aria-hidden="true" />
          Insights
        </Button>
        <Button variant="ghost" size="sm" className="gap-2" onClick={onShare} aria-label="Share plan">
          <ShareIcon size={14} aria-hidden="true" />
          Share
        </Button>
        <ProfileDropdown />
      </nav>
    </header>
  )
})
