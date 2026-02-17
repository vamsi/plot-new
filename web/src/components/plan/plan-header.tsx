// =============================================================================
// PLAN HEADER COMPONENT
// Top header bar for the plan workspace
// =============================================================================

import { memo } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Logo } from '@/components/icons'
import { Star, Send, Settings, Download, Table, FileCode } from 'lucide-react'

// =============================================================================
// PROPS
// =============================================================================

interface PlanHeaderProps {
  planName: string
  icon?: string | null
  tasksComplete: number
  totalTasks: number
  isFavorite: boolean
  onLogoClick: () => void
  onFavoriteToggle: () => void
  onSettings?: () => void
  onShare?: () => void
  onExportCSV?: () => void
  onExportMarkdown?: () => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export const PlanHeader = memo(function PlanHeader({
  planName,
  icon,
  tasksComplete,
  totalTasks,
  isFavorite,
  onLogoClick,
  onFavoriteToggle,
  onSettings,
  onShare,
  onExportCSV,
  onExportMarkdown,
}: PlanHeaderProps) {
  return (
    <header className="h-14 border-b border-border flex items-center px-5 gap-4 flex-shrink-0" role="banner">
      <button
        onClick={onLogoClick}
        className="flex items-center gap-2.5 hover:opacity-80 transition-opacity"
        aria-label="Go to home"
      >
        <Logo size={22} />
        <span className="text-sm font-semibold text-foreground">Plot</span>
      </button>

      <div className="flex items-center gap-3 flex-1 min-w-0">
        <h1 className="text-sm font-medium text-foreground truncate">
          {icon && <span className="mr-1.5">{icon}</span>}
          {planName}
        </h1>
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

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" aria-label="Export plan">
            <Download className="size-3.5" />
            <span className="hidden sm:inline">Export</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onExportCSV}>
            <Table size={14} className="mr-2" />
            Export as CSV
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onExportMarkdown}>
            <FileCode size={14} className="mr-2" />
            Export as Markdown
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="ghost" size="icon-sm" onClick={onSettings} aria-label="Plan settings">
        <Settings className="size-4" />
      </Button>

      <Button variant="outline" size="sm" className="gap-1.5" onClick={onShare} aria-label="Share plan">
        <Send className="size-3.5" />
        Share
      </Button>
    </header>
  )
})
