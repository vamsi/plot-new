// =============================================================================
// PLOT READY VIEW — Landing screen after plan generation completes
// =============================================================================
//
// Replaces the LiveBoard area when generation completes. Shows:
//   1. Stunning hero with animated success state
//   2. Plan summary stats with visual flair
//   3. Group overview with color-coded timeline
//   4. Artifact gallery with shimmer placeholders that fill in as artifacts generate
//   5. Share + CTA buttons (visible immediately, not blocked by artifacts)
//

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Share2, ArrowRight, Sparkles, Clock, ListChecks, Layers } from 'lucide-react'
import { CheckIcon } from '@/components/icons'

// =============================================================================
// TYPES
// =============================================================================

export interface PlotReadyArtifact {
  artifact_id: string
  artifact_title: string
  artifact_type: string
  type_label: string
  type_color: string
  task_title: string
  preview_content?: Record<string, unknown>
}

export interface PlotReadyViewProps {
  plotId: string
  plotTitle: string
  totalTasks: number
  groupNames: string[]
  durationDays: number
  artifactTotal: number
  artifacts: PlotReadyArtifact[]
  durationSeconds?: number
  onShare: () => void
  onOpenPlan: () => void
  onArtifactClick?: (artifactId: string) => void
}

// =============================================================================
// TYPE CONFIG — reused from brief-artifacts
// =============================================================================

const TYPE_CONFIG: Record<string, { icon: string; bg: string; border: string; gradient: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', gradient: 'from-emerald-500/5 to-emerald-500/0' },
  document: { icon: '📄', bg: 'bg-blue-500/10', border: 'border-blue-500/20', gradient: 'from-blue-500/5 to-blue-500/0' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10', border: 'border-amber-500/20', gradient: 'from-amber-500/5 to-amber-500/0' },
  email: { icon: '✉️', bg: 'bg-purple-500/10', border: 'border-purple-500/20', gradient: 'from-purple-500/5 to-purple-500/0' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10', border: 'border-pink-500/20', gradient: 'from-pink-500/5 to-pink-500/0' },
  code: { icon: '💻', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20', gradient: 'from-indigo-500/5 to-indigo-500/0' },
  custom: { icon: '📎', bg: 'bg-gray-500/10', border: 'border-gray-500/20', gradient: 'from-gray-500/5 to-gray-500/0' },
}

// =============================================================================
// SHIMMER TILE — placeholder while artifact generates
// =============================================================================

function ShimmerTile({ index }: { index: number }) {
  return (
    <div
      className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur-sm p-5 space-y-3 animate-pulse"
      style={{ animationDelay: `${index * 120}ms` }}
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-muted/60" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-3/4 bg-muted rounded-full" />
          <div className="h-2.5 w-1/2 bg-muted/60 rounded-full" />
        </div>
      </div>
      <div className="h-2.5 w-full bg-muted/30 rounded-full" />
      <div className="h-2.5 w-2/3 bg-muted/30 rounded-full" />
    </div>
  )
}

// =============================================================================
// ARTIFACT TILE — real artifact that fades in
// =============================================================================

function ArtifactTile({ artifact, onClick }: { artifact: PlotReadyArtifact; onClick?: () => void }) {
  const config = TYPE_CONFIG[artifact.artifact_type] || TYPE_CONFIG.custom

  return (
    <button
      onClick={onClick}
      className={cn(
        'text-left rounded-2xl border border-border/60 bg-card/80 backdrop-blur-sm p-5',
        'bg-gradient-to-br', config.gradient,
        'animate-in fade-in slide-in-from-bottom-3 duration-500',
        'hover:shadow-md hover:border-border hover:-translate-y-0.5',
        'transition-all cursor-pointer w-full group',
      )}
    >
      <div className="flex items-center gap-3">
        <div className={cn(
          'w-10 h-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0',
          'shadow-sm border',
          config.bg, config.border,
        )}>
          {config.icon}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">
            {artifact.artifact_title}
          </h4>
          <span className="text-xs text-muted-foreground">{artifact.type_label}</span>
        </div>
      </div>

      {/* Mini preview */}
      <ArtifactMiniPreview type={artifact.artifact_type} content={artifact.preview_content} />

      {/* Task context */}
      <div className="mt-3 pt-2.5 border-t border-border/40">
        <span className="text-[11px] text-muted-foreground/60 truncate block">
          {artifact.task_title}
        </span>
      </div>
    </button>
  )
}

// =============================================================================
// ARTIFACT MINI PREVIEW — lightweight preview within tile
// =============================================================================

function ArtifactMiniPreview({ type, content }: { type: string; content?: Record<string, unknown> }) {
  if (!content) return null

  switch (type) {
    case 'spreadsheet': {
      const headers = (content.headers as string[]) || []
      if (headers.length === 0) return null
      return (
        <div className="mt-3 flex gap-1.5 overflow-hidden">
          {headers.slice(0, 3).map((h, i) => (
            <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-muted/60 text-muted-foreground truncate font-medium">
              {String(h)}
            </span>
          ))}
          {headers.length > 3 && (
            <span className="text-[10px] text-muted-foreground/50 self-center">+{headers.length - 3}</span>
          )}
        </div>
      )
    }
    case 'checklist': {
      const items = (content.items as Array<{ text?: string; title?: string }>) || []
      if (items.length === 0) return null
      return (
        <div className="mt-3 space-y-1">
          {items.slice(0, 3).map((item, i) => (
            <div key={i} className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <div className="w-3 h-3 rounded border border-border/80 flex-shrink-0" />
              <span className="truncate">{item.title || item.text || ''}</span>
            </div>
          ))}
          {items.length > 3 && (
            <span className="text-[10px] text-muted-foreground/50 pl-5">+{items.length - 3} more</span>
          )}
        </div>
      )
    }
    case 'email': {
      const subject = String(content.subject || '')
      const to = String(content.to || '')
      if (!subject) return null
      return (
        <div className="mt-3 space-y-1">
          <p className="text-[11px] text-foreground/80 font-medium truncate">{subject}</p>
          {to && <p className="text-[10px] text-muted-foreground/60 truncate">To: {to}</p>}
        </div>
      )
    }
    case 'document': {
      const sections = (content.sections as Array<{ heading?: string }>) || []
      if (sections.length === 0) return null
      return (
        <div className="mt-3 space-y-0.5">
          {sections.slice(0, 3).map((s, i) => (
            <p key={i} className="text-[10px] text-muted-foreground truncate">
              {i === 0 ? '' : ''}{s.heading || ''}
            </p>
          ))}
        </div>
      )
    }
    case 'code': {
      const filename = String(content.filename || '')
      const language = String(content.language || '')
      return (
        <div className="mt-3">
          {filename && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-mono text-muted-foreground truncate">{filename}</span>
              {language && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground/70 uppercase font-medium">
                  {language}
                </span>
              )}
            </div>
          )}
        </div>
      )
    }
    default:
      return null
  }
}

// =============================================================================
// PLOT READY VIEW (main export)
// =============================================================================

export function PlotReadyView({
  plotTitle,
  totalTasks,
  groupNames,
  durationDays,
  artifactTotal,
  artifacts,
  durationSeconds,
  onShare,
  onOpenPlan,
  onArtifactClick,
}: PlotReadyViewProps) {
  const hasArtifacts = artifactTotal > 0
  const allDone = artifacts.length >= artifactTotal && artifactTotal > 0
  const artifactsGenerating = hasArtifacts && !allDone

  return (
    <div className="flex-1 overflow-y-auto">
      {/* Subtle gradient background */}
      <div className="relative">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/[0.03] via-transparent to-transparent pointer-events-none" />

        <div className="relative max-w-4xl mx-auto px-4 md:px-6 py-8 md:py-16">
          {/* Hero */}
          <div className="text-center mb-12 animate-in fade-in slide-in-from-bottom-4 duration-700">
            {/* Success icon with glow */}
            <div className="relative inline-flex mb-6">
              <div className="absolute inset-0 rounded-full bg-emerald-500/20 blur-xl scale-150" />
              <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/15 border-2 border-emerald-500/30 shadow-lg shadow-emerald-500/10">
                <CheckIcon size={28} className="text-emerald-500" />
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3 tracking-tight">
              {plotTitle.length <= 50 ? `${plotTitle} is ready` : 'Your plan is ready'}
            </h1>
            <p className="text-base md:text-lg text-muted-foreground max-w-xl mx-auto leading-relaxed">
              {totalTasks} task{totalTasks !== 1 ? 's' : ''}
              {artifactTotal > 0 ? ` and ${artifactTotal} artifact${artifactTotal !== 1 ? 's' : ''}` : ''}
              {' '}generated
              {durationSeconds != null ? ` in ${durationSeconds}s` : ''}
            </p>
          </div>

          {/* Stats cards */}
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-12 animate-in fade-in duration-600"
            style={{ animationDelay: '150ms' }}
          >
            <StatCard icon={<ListChecks size={18} />} label="Tasks" value={totalTasks} color="blue" />
            <StatCard icon={<Layers size={18} />} label="Groups" value={groupNames.length} color="violet" />
            {durationDays > 0 && (
              <StatCard icon={<Clock size={18} />} label="Days" value={durationDays} color="amber" />
            )}
            {hasArtifacts && (
              <StatCard
                icon={<Sparkles size={18} />}
                label="Artifacts"
                value={artifacts.length}
                suffix={artifactsGenerating ? `/${artifactTotal}` : undefined}
                animate={artifactsGenerating}
                color="emerald"
              />
            )}
          </div>

          {/* Group timeline */}
          {groupNames.length > 0 && (
            <div
              className="mb-12 animate-in fade-in duration-600"
              style={{ animationDelay: '250ms' }}
            >
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {groupNames.map((name, i) => (
                  <div key={i} className="flex items-center gap-2 flex-shrink-0">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-card border border-border/60 shadow-xs">
                      <div
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: PHASE_COLORS[i % PHASE_COLORS.length] }}
                      />
                      <span className="text-xs font-medium text-foreground whitespace-nowrap">{name}</span>
                    </div>
                    {i < groupNames.length - 1 && (
                      <div className="w-4 h-px bg-border flex-shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CTA row — prominent, visible immediately */}
          <div
            className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mb-10 md:mb-14 animate-in fade-in duration-600"
            style={{ animationDelay: '350ms' }}
          >
            <Button
              size="lg"
              onClick={onOpenPlan}
              className="gap-2 rounded-xl h-12 px-8 shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/30 transition-shadow w-full sm:w-auto"
            >
              Let's get started
              <ArrowRight size={16} />
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={onShare}
              className="gap-2 rounded-xl h-12 px-6 shadow-xs w-full sm:w-auto"
            >
              <Share2 size={16} />
              Share
            </Button>
          </div>

          {/* Artifact gallery */}
          {hasArtifacts && (
            <div
              className="animate-in fade-in duration-600"
              style={{ animationDelay: '450ms' }}
            >
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2.5">
                  <Sparkles size={14} className="text-muted-foreground" />
                  <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                    Artifacts
                  </h2>
                </div>
                {artifactsGenerating && (
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-xs text-muted-foreground">
                      Generating artifacts...
                    </span>
                  </div>
                )}
                {allDone && (
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    {artifacts.length} artifacts ready
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Render real artifacts first */}
                {artifacts.map((artifact) => (
                  <ArtifactTile
                    key={artifact.artifact_id}
                    artifact={artifact}
                    onClick={() => onArtifactClick?.(artifact.artifact_id)}
                  />
                ))}

                {/* Shimmer placeholders for remaining */}
                {Array.from({ length: Math.max(0, artifactTotal - artifacts.length) }).map((_, i) => (
                  <ShimmerTile key={`shimmer-${i}`} index={i} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// STAT CARD — elevated metric display
// =============================================================================

const COLOR_MAP = {
  blue: { bg: 'bg-blue-500/8', border: 'border-blue-500/15', icon: 'text-blue-500' },
  violet: { bg: 'bg-violet-500/8', border: 'border-violet-500/15', icon: 'text-violet-500' },
  amber: { bg: 'bg-amber-500/8', border: 'border-amber-500/15', icon: 'text-amber-500' },
  emerald: { bg: 'bg-emerald-500/8', border: 'border-emerald-500/15', icon: 'text-emerald-500' },
} as const

function StatCard({
  icon,
  label,
  value,
  suffix,
  animate,
  color = 'blue',
}: {
  icon: React.ReactNode
  label: string
  value: number
  suffix?: string
  animate?: boolean
  color?: keyof typeof COLOR_MAP
}) {
  const c = COLOR_MAP[color]
  return (
    <div className={cn(
      'rounded-2xl border p-4 text-center',
      c.bg, c.border,
    )}>
      <div className={cn('flex items-center justify-center mb-2', c.icon)}>
        {icon}
      </div>
      <div className={cn('text-2xl font-bold text-foreground tabular-nums', animate && 'animate-pulse')}>
        {value}{suffix}
      </div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground mt-1 font-medium">{label}</div>
    </div>
  )
}

// =============================================================================
// PHASE COLORS — consistent with board view
// =============================================================================

const PHASE_COLORS = [
  '#6366f1', '#8b5cf6', '#a855f7', '#ec4899', '#f43f5e', '#ef4444',
  '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#10b981',
  '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6',
]
