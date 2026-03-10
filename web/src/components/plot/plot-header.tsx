// =============================================================================
// PLOT HEADER COMPONENT
// Top header bar for the plot page — responsive mobile/desktop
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
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu'
import { Logo } from '@/components/icons'
import { Star, Send, Settings, Download, Table, FileCode, Archive, BarChart3, Layers, MessageSquare, BookTemplate, MoreHorizontal, Zap, Play, ListChecks, Library, FileEdit } from 'lucide-react'
import type { GenerationDepth } from '@/types'
import { useMobile } from '@/hooks/use-mobile'

// =============================================================================
// PROPS
// =============================================================================

const DEPTH_CONFIG: Record<GenerationDepth, { label: string; icon: typeof ListChecks; color: string }> = {
  plan: { label: 'Plan', icon: ListChecks, color: 'text-blue-500' },
  curate: { label: 'Curate', icon: Library, color: 'text-amber-500' },
  produce: { label: 'Produce', icon: FileEdit, color: 'text-emerald-500' },
}

interface PlotHeaderProps {
  plotName: string
  icon?: string | null
  tasksComplete: number
  totalTasks: number
  isFavorite: boolean
  generationDepth?: GenerationDepth
  onDepthChange?: (depth: GenerationDepth) => void
  onLogoClick: () => void
  onFavoriteToggle: () => void
  onSettings?: () => void
  onShare?: () => void
  onExportCSV?: () => void
  onExportMarkdown?: () => void
  onTrash?: () => void
  trashCount?: number
  onArtifactsGallery?: () => void
  showInsights?: boolean
  onToggleInsights?: () => void
  onCommunicate?: (type: string) => void
  onSaveAsTemplate?: () => void
  onAutomations?: () => void
  onRun?: () => void
}

// =============================================================================
// DEPTH PICKER (shared between mobile and desktop)
// =============================================================================

function DepthPicker({
  depth,
  onChange,
  size = 'default',
}: {
  depth: GenerationDepth
  onChange: (d: GenerationDepth) => void
  size?: 'compact' | 'default'
}) {
  const cfg = DEPTH_CONFIG[depth]
  const Icon = cfg.icon
  const isCompact = size === 'compact'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={cn(
          'flex items-center font-medium bg-muted/50 hover:bg-muted transition-colors rounded',
          isCompact ? 'gap-1 px-1.5 py-0.5 text-[10px]' : 'gap-1.5 px-2 py-1 text-xs rounded-md',
        )}>
          <Icon className={cn(isCompact ? 'size-3' : 'size-3.5', cfg.color)} />
          <span className="text-muted-foreground">{cfg.label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={isCompact ? 'w-40' : 'w-44'}>
        {(Object.keys(DEPTH_CONFIG) as GenerationDepth[]).map(d => {
          const c = DEPTH_CONFIG[d]
          const DIcon = c.icon
          return (
            <DropdownMenuItem key={d} onClick={() => onChange(d)} className={cn(d === depth && 'bg-accent')}>
              <DIcon size={14} className={cn('mr-2', c.color)} />
              {c.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// COMPONENT
// =============================================================================

export const PlotHeader = memo(function PlotHeader({
  plotName,
  icon,
  tasksComplete,
  totalTasks,
  isFavorite,
  generationDepth,
  onDepthChange,
  onLogoClick,
  onFavoriteToggle,
  onSettings,
  onShare,
  onExportCSV,
  onExportMarkdown,
  onTrash,
  trashCount,
  onArtifactsGallery,
  showInsights,
  onToggleInsights,
  onCommunicate,
  onSaveAsTemplate,
  onAutomations,
  onRun,
}: PlotHeaderProps) {
  const isMobile = useMobile()

  if (isMobile) {
    return (
      <header className="h-12 border-b border-border flex items-center px-3 gap-2 flex-shrink-0" role="banner">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <h1 className="text-sm font-medium text-foreground truncate">
            {icon && <span className="mr-1">{icon}</span>}
            {plotName}
          </h1>
          <button
            onClick={onFavoriteToggle}
            className="flex-shrink-0 p-1 rounded-md hover:bg-accent transition-colors"
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star
              className={cn(
                'w-4 h-4 transition-colors',
                isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground'
              )}
            />
          </button>
          <Badge variant="muted" className="text-[10px]">
            {tasksComplete}/{totalTasks}
          </Badge>
          {generationDepth && onDepthChange && (
            <DepthPicker depth={generationDepth} onChange={onDepthChange} size="compact" />
          )}
        </div>

        {/* Share — icon only on mobile */}
        {onShare && (
          <Button variant="ghost" size="icon-sm" onClick={onShare} aria-label="Share">
            <Send className="size-4" />
          </Button>
        )}

        {/* Overflow menu — all secondary actions */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More actions">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={onArtifactsGallery}>
              <Layers size={14} className="mr-2" />
              Artifacts
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleInsights}>
              <BarChart3 size={14} className="mr-2" />
              Insights
            </DropdownMenuItem>
            {onAutomations && (
              <DropdownMenuItem onClick={onAutomations}>
                <Zap size={14} className="mr-2" />
                Automations
              </DropdownMenuItem>
            )}
            {onRun && (
              <DropdownMenuItem onClick={onRun}>
                <Play size={14} className="mr-2" />
                Run
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onExportCSV}>
              <Table size={14} className="mr-2" />
              Export CSV
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onExportMarkdown}>
              <FileCode size={14} className="mr-2" />
              Export Markdown
            </DropdownMenuItem>
            {onSaveAsTemplate && (
              <DropdownMenuItem onClick={onSaveAsTemplate}>
                <BookTemplate size={14} className="mr-2" />
                Save as Template
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onTrash}>
              <Archive size={14} className="mr-2" />
              Archived tasks
              {(trashCount ?? 0) > 0 && (
                <span className="ml-auto text-xs text-muted-foreground">{trashCount}</span>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onSettings}>
              <Settings size={14} className="mr-2" />
              Settings
            </DropdownMenuItem>
            {onCommunicate && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <MessageSquare size={14} className="mr-2" />
                    Communicate
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem onClick={() => onCommunicate('status_update')}>Status Update</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('stakeholder_report')}>Stakeholder Report</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('handoff')}>Handoff Document</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('meeting_agenda')}>Meeting Agenda</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('summary')}>Summary</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    )
  }

  // ── Desktop layout (unchanged) ──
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
          {plotName}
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
        {generationDepth && onDepthChange && (
          <DepthPicker depth={generationDepth} onChange={onDepthChange} />
        )}
      </div>

      {/* Plot-level actions — grouped by intent */}
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onArtifactsGallery} aria-label="Artifacts gallery">
          <Layers className="size-3.5" />
          <span className="hidden sm:inline">Artifacts</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={cn('gap-1.5', showInsights ? 'text-foreground bg-muted' : 'text-muted-foreground')}
          onClick={onToggleInsights}
          aria-label="Toggle insights"
        >
          <BarChart3 className="size-3.5" />
          <span className="hidden sm:inline">Insights</span>
        </Button>
        {onAutomations && (
          <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onAutomations} aria-label="Automations">
            <Zap className="size-3.5" />
            <span className="hidden sm:inline">Automations</span>
          </Button>
        )}
        {onRun && (
          <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onRun} aria-label="Run">
            <Play className="size-3.5" />
            <span className="hidden sm:inline">Run</span>
          </Button>
        )}
      </div>

      <div className="w-px h-5 bg-border" />

      {/* Plot management */}
      <div className="flex items-center gap-0.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Export plot">
              <Download className="size-4" />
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
            {onSaveAsTemplate && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onSaveAsTemplate}>
                  <BookTemplate size={14} className="mr-2" />
                  Save as Template
                </DropdownMenuItem>
              </>
            )}
            {onCommunicate && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <MessageSquare size={14} className="mr-2" />
                    Communicate
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem onClick={() => onCommunicate('status_update')}>Status Update</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('stakeholder_report')}>Stakeholder Report</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('handoff')}>Handoff Document</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('meeting_agenda')}>Meeting Agenda</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onCommunicate('summary')}>Summary</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button variant="ghost" size="icon-sm" onClick={onTrash} aria-label="Archived tasks" className="relative">
          <Archive className="size-4" />
          {(trashCount ?? 0) > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-destructive text-destructive-foreground text-[9px] flex items-center justify-center font-medium">
              {trashCount}
            </span>
          )}
        </Button>

        <Button variant="ghost" size="icon-sm" onClick={onSettings} aria-label="Plot settings">
          <Settings className="size-4" />
        </Button>
      </div>

      <Button variant="outline" size="sm" className="gap-1.5" onClick={onShare} aria-label="Share plot">
        <Send className="size-3.5" />
        Share
      </Button>
    </header>
  )
})
