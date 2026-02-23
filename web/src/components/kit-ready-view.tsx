// =============================================================================
// KIT READY VIEW — Execution kit landing after plan generation completes
// =============================================================================
//
// Replaces the LiveBoard area when generation completes. Shows:
//   1. Plan summary (title, stats)
//   2. Artifact gallery with shimmer placeholders that fill in as artifacts generate
//   3. Share + Execute CTAs (visible immediately, not blocked by artifacts)
//

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Share2, ArrowRight } from 'lucide-react'
import { CheckIcon } from '@/components/icons'

// =============================================================================
// TYPES
// =============================================================================

export interface KitArtifact {
  artifact_id: string
  artifact_title: string
  artifact_type: string
  type_label: string
  type_color: string
  task_title: string
  preview_content?: Record<string, unknown>
}

export interface KitReadyViewProps {
  plotId: string
  plotTitle: string
  totalTasks: number
  phaseNames: string[]
  durationDays: number
  score: number
  kitTotal: number
  artifacts: KitArtifact[]
  onShare: () => void
  onOpenPlan: () => void
  onArtifactClick?: (artifactId: string) => void
}

// =============================================================================
// TYPE CONFIG — reused from brief-artifacts
// =============================================================================

const TYPE_CONFIG: Record<string, { icon: string; bg: string; border: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  document: { icon: '📄', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10', border: 'border-amber-500/20' },
  email: { icon: '✉️', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10', border: 'border-pink-500/20' },
  code: { icon: '💻', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20' },
  custom: { icon: '📎', bg: 'bg-gray-500/10', border: 'border-gray-500/20' },
}

// =============================================================================
// SHIMMER TILE — placeholder while artifact generates
// =============================================================================

function ShimmerTile({ index }: { index: number }) {
  return (
    <div
      className="rounded-xl border border-border bg-card p-4 space-y-3 animate-pulse"
      style={{ animationDelay: `${index * 100}ms` }}
    >
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-muted/60" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-3/4 bg-muted rounded" />
          <div className="h-2.5 w-1/2 bg-muted/60 rounded" />
        </div>
      </div>
      <div className="h-2.5 w-full bg-muted/40 rounded" />
      <div className="h-2.5 w-2/3 bg-muted/40 rounded" />
    </div>
  )
}

// =============================================================================
// ARTIFACT TILE — real artifact that fades in
// =============================================================================

function ArtifactTile({ artifact, onClick }: { artifact: KitArtifact; onClick?: () => void }) {
  const config = TYPE_CONFIG[artifact.artifact_type] || TYPE_CONFIG.custom

  return (
    <button
      onClick={onClick}
      className="text-left rounded-xl border border-border bg-card p-4 animate-in fade-in slide-in-from-bottom-2 duration-300 hover:shadow-sm hover:border-foreground/20 transition-all cursor-pointer w-full"
    >
      <div className="flex items-center gap-3">
        <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0', config.bg)}>
          {config.icon}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-medium text-foreground truncate">{artifact.artifact_title}</h4>
          <span className="text-xs text-muted-foreground">{artifact.type_label}</span>
        </div>
      </div>

      {/* Mini preview */}
      <ArtifactMiniPreview type={artifact.artifact_type} content={artifact.preview_content} />

      {/* Task context */}
      <div className="mt-2.5 pt-2 border-t border-border/50">
        <span className="text-[11px] text-muted-foreground/70 truncate block">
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
        <div className="mt-2.5 flex gap-1 overflow-hidden">
          {headers.slice(0, 3).map((h, i) => (
            <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground truncate">
              {String(h)}
            </span>
          ))}
          {headers.length > 3 && (
            <span className="text-[10px] text-muted-foreground/50">+{headers.length - 3}</span>
          )}
        </div>
      )
    }
    case 'checklist': {
      const items = (content.items as Array<{ text?: string; title?: string }>) || []
      if (items.length === 0) return null
      return (
        <div className="mt-2.5 space-y-0.5">
          {items.slice(0, 2).map((item, i) => (
            <div key={i} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <div className="w-2.5 h-2.5 rounded-sm border border-border flex-shrink-0" />
              <span className="truncate">{item.title || item.text || ''}</span>
            </div>
          ))}
          {items.length > 2 && (
            <span className="text-[10px] text-muted-foreground/50">+{items.length - 2} more</span>
          )}
        </div>
      )
    }
    case 'email': {
      const subject = String(content.subject || '')
      if (!subject) return null
      return (
        <p className="mt-2.5 text-[10px] text-muted-foreground truncate">{subject}</p>
      )
    }
    case 'document': {
      const sections = (content.sections as Array<{ heading?: string }>) || []
      if (sections.length === 0) return null
      return (
        <p className="mt-2.5 text-[10px] text-muted-foreground truncate">
          {sections[0]?.heading || ''}
        </p>
      )
    }
    default:
      return null
  }
}

// =============================================================================
// KIT READY VIEW (main export)
// =============================================================================

export function KitReadyView({
  plotTitle,
  totalTasks,
  phaseNames,
  durationDays,
  score,
  kitTotal,
  artifacts,
  onShare,
  onOpenPlan,
  onArtifactClick,
}: KitReadyViewProps) {
  const hasArtifacts = kitTotal > 0
  const allDone = artifacts.length >= kitTotal && kitTotal > 0
  const artifactsGenerating = hasArtifacts && !allDone

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 py-12">
        {/* Header */}
        <div className="text-center mb-10 animate-in fade-in slide-in-from-bottom-3 duration-500">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 mb-5">
            <CheckIcon size={24} className="text-emerald-500" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">
            {hasArtifacts ? 'Your execution kit is ready' : 'Your plan is ready'}
          </h1>
          <p className="text-base text-muted-foreground max-w-lg mx-auto">
            {plotTitle}
          </p>
        </div>

        {/* Stats row */}
        <div
          className="flex items-center justify-center gap-6 mb-10 animate-in fade-in duration-500"
          style={{ animationDelay: '100ms' }}
        >
          <StatPill label="Tasks" value={totalTasks} />
          <StatPill label="Phases" value={phaseNames.length} />
          {durationDays > 0 && <StatPill label="Days" value={durationDays} />}
          {score > 0 && <StatPill label="Score" value={score} />}
          {hasArtifacts && (
            <StatPill
              label="Artifacts"
              value={artifacts.length}
              suffix={artifactsGenerating ? `/${kitTotal}` : undefined}
              animate={artifactsGenerating}
            />
          )}
        </div>

        {/* CTA row — visible immediately */}
        <div
          className="flex items-center justify-center gap-3 mb-10 animate-in fade-in duration-500"
          style={{ animationDelay: '200ms' }}
        >
          <Button variant="outline" size="lg" onClick={onShare} className="gap-2">
            <Share2 size={16} />
            Share this plan
          </Button>
          <Button size="lg" onClick={onOpenPlan} className="gap-2">
            Start executing
            <ArrowRight size={16} />
          </Button>
        </div>

        {/* Artifact gallery */}
        {hasArtifacts && (
          <div
            className="animate-in fade-in duration-500"
            style={{ animationDelay: '300ms' }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                Execution Kit
              </h2>
              {artifactsGenerating && (
                <span className="text-xs text-muted-foreground animate-pulse">
                  Generating artifacts...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Render real artifacts first */}
              {artifacts.map((artifact) => (
                <ArtifactTile key={artifact.artifact_id} artifact={artifact} onClick={() => onArtifactClick?.(artifact.artifact_id)} />
              ))}

              {/* Shimmer placeholders for remaining */}
              {Array.from({ length: Math.max(0, kitTotal - artifacts.length) }).map((_, i) => (
                <ShimmerTile key={`shimmer-${i}`} index={i} />
              ))}
            </div>

            {/* All artifacts failed fallback */}
            {kitTotal > 0 && artifacts.length === 0 && allDone && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                Artifacts coming soon
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// STAT PILL — metric display
// =============================================================================

function StatPill({
  label,
  value,
  suffix,
  animate,
}: {
  label: string
  value: number
  suffix?: string
  animate?: boolean
}) {
  return (
    <div className="text-center">
      <div className={cn('text-xl font-bold text-foreground tabular-nums', animate && 'animate-pulse')}>
        {value}{suffix}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{label}</div>
    </div>
  )
}
