// =============================================================================
// TASK SWIPE CARD — Individual task card for the swipe review UI
// =============================================================================

import { useMemo, useRef } from 'react'
import { cn } from '@/lib/utils'
import { StatusIcon, ArtifactPreview, relativeTime } from './outline-shared'
import { ARTIFACT_TYPE_CONFIG, getArtifactTypeConfig } from '@/components/artifacts/artifact-type-config'
import type { Task, Artifact } from '@/types'

const PRIORITY_COLORS: Record<string, string> = {
  urgent: 'bg-priority-urgent/15 text-priority-urgent',
  high: 'bg-priority-high/15 text-priority-high',
  medium: 'bg-priority-medium/15 text-priority-medium',
  low: 'bg-priority-low/15 text-priority-low',
}

// Type-appropriate skeleton previews so you can tell what a suggestion will be
function SuggestionSkeleton({ type }: { type: string }) {
  switch (type) {
    case 'spreadsheet':
      return (
        <div className="mt-1.5 overflow-hidden rounded border border-border/30 text-[10px]">
          <div className="flex bg-muted/30 border-b border-border/30">
            {['Col A', 'Col B', 'Col C'].map((h) => (
              <div key={h} className="px-1.5 py-0.5 text-muted-foreground/30 truncate flex-1">{h}</div>
            ))}
          </div>
          {[0, 1].map((r) => (
            <div key={r} className="flex border-b border-border/20 last:border-0">
              {[0, 1, 2].map((c) => (
                <div key={c} className="px-1.5 py-0.5 flex-1">
                  <div className="h-2 rounded-sm bg-muted-foreground/8 w-full" />
                </div>
              ))}
            </div>
          ))}
        </div>
      )
    case 'checklist':
      return (
        <div className="mt-1.5 space-y-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-sm border border-border/40 flex-shrink-0" />
              <div className="h-2 rounded-sm bg-muted-foreground/8" style={{ width: `${70 - i * 15}%` }} />
            </div>
          ))}
        </div>
      )
    case 'email':
      return (
        <div className="mt-1.5 space-y-1">
          <div className="flex items-center gap-1">
            <span className="text-[9px] text-muted-foreground/30">To:</span>
            <div className="h-2 rounded-sm bg-muted-foreground/8 w-16" />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[9px] text-muted-foreground/30">Re:</span>
            <div className="h-2 rounded-sm bg-muted-foreground/8 w-24" />
          </div>
          <div className="h-px bg-border/30 my-0.5" />
          <div className="space-y-0.5">
            <div className="h-1.5 rounded-sm bg-muted-foreground/6 w-full" />
            <div className="h-1.5 rounded-sm bg-muted-foreground/6 w-4/5" />
          </div>
        </div>
      )
    case 'code':
      return (
        <div className="mt-1.5 rounded bg-muted/30 p-1.5 font-mono space-y-0.5">
          {[100, 80, 60, 90].map((w, i) => (
            <div key={i} className="h-1.5 rounded-sm bg-muted-foreground/8" style={{ width: `${w}%`, marginLeft: i === 2 ? '8%' : 0 }} />
          ))}
        </div>
      )
    case 'document':
    default:
      return (
        <div className="mt-1.5 space-y-1">
          <div className="h-2 rounded-sm bg-muted-foreground/10 w-3/5" />
          <div className="space-y-0.5">
            <div className="h-1.5 rounded-sm bg-muted-foreground/6 w-full" />
            <div className="h-1.5 rounded-sm bg-muted-foreground/6 w-11/12" />
            <div className="h-1.5 rounded-sm bg-muted-foreground/6 w-3/4" />
          </div>
        </div>
      )
  }
}

interface TaskSwipeCardProps {
  task: Task
  artifacts: Artifact[]
  style?: React.CSSProperties
  swipeDirection: 'left' | 'right' | null
  swipeProgress: number
  isDragging: boolean
  handlers?: Record<string, (e: React.PointerEvent) => void>
  isTop?: boolean
  stackIndex: number
  onArtifactClick?: (artifact: Artifact) => void
  onCardClick?: () => void
  leftActionLabel?: string
}

export function TaskSwipeCard({
  task,
  artifacts,
  style,
  swipeDirection,
  swipeProgress,
  isDragging,
  handlers,
  isTop = false,
  stackIndex,
  onArtifactClick,
  onCardClick,
  leftActionLabel = 'Skip',
}: TaskSwipeCardProps) {
  const pointerStart = useRef<{ x: number; y: number } | null>(null)

  // Compute artifact suggestions (hints not yet generated)
  const suggestions = useMemo(() => {
    const aiSuggestions = task.ai_suggestions || {}
    const hints = (aiSuggestions.artifact_hints as Array<{ type: string; title: string }>) || []
    if (hints.length === 0) return []
    const existingTitles = new Set(artifacts.map((a) => a.title.toLowerCase()))
    return hints.filter((h) => !existingTitles.has(h.title.toLowerCase()))
  }, [task.ai_suggestions, artifacts])

  const stackStyles: React.CSSProperties =
    stackIndex === 0
      ? {}
      : {
          transform: `scale(${1 - stackIndex * 0.05}) translateY(${stackIndex * 8}px)`,
          filter: `blur(${stackIndex * 0.5}px)`,
        }

  const zIndex = 30 - stackIndex * 10

  // Wrap handlers to track pointer start for click-vs-drag detection
  const wrappedHandlers = isTop && handlers
    ? {
        ...handlers,
        onPointerDown: (e: React.PointerEvent) => {
          pointerStart.current = { x: e.clientX, y: e.clientY }
          handlers.onPointerDown(e)
        },
      }
    : undefined

  const hasArtifactsOrSuggestions = artifacts.length > 0 || suggestions.length > 0

  return (
    <div
      className={cn(
        'absolute inset-0 rounded-xl border border-border bg-card shadow-lg overflow-hidden',
        isTop && 'cursor-grab',
        isTop && isDragging && 'cursor-grabbing',
      )}
      style={{
        zIndex,
        touchAction: isTop ? 'pan-y' : undefined,
        ...stackStyles,
        ...(isTop ? style : {}),
      }}
      onClick={(e) => {
        if (pointerStart.current) {
          const dx = Math.abs(e.clientX - pointerStart.current.x)
          const dy = Math.abs(e.clientY - pointerStart.current.y)
          if (dx > 5 || dy > 5) return
        }
        if (isTop && onCardClick) onCardClick()
      }}
      {...wrappedHandlers}
    >
      {/* Swipe overlays */}
      {isTop && (
        <>
          {/* Right swipe — Done */}
          <div
            className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none"
            style={{ opacity: swipeDirection === 'right' ? swipeProgress * 0.8 : 0 }}
          >
            <div className="bg-status-done/20 rounded-xl absolute inset-0" />
            <div className="relative flex items-center gap-2 text-status-done font-semibold text-lg">
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                <circle cx="14" cy="14" r="13" fill="var(--status-done)" />
                <path d="M8 14.5l4 4 8-8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Done
            </div>
          </div>
          {/* Left swipe — chosen status action */}
          <div
            className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none"
            style={{ opacity: swipeDirection === 'left' ? swipeProgress * 0.8 : 0 }}
          >
            <div className="bg-muted-foreground/10 rounded-xl absolute inset-0" />
            <div className="relative flex items-center gap-2 text-muted-foreground font-semibold text-lg">
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                <circle cx="14" cy="14" r="13" stroke="currentColor" strokeWidth="2" />
                <path d="M8 14h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M11 11l-3 3 3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {leftActionLabel}
            </div>
          </div>
        </>
      )}

      {/* Card content — scrollable */}
      <div className="relative z-0 p-5 h-full flex flex-col overflow-y-auto">
        {/* Header row */}
        <div className="flex items-center gap-2 mb-3 flex-shrink-0">
          <StatusIcon status={task.status} />
          <span className="text-xs font-mono text-muted-foreground">{task.key}</span>
          {task.priority && (
            <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded', PRIORITY_COLORS[task.priority])}>
              {task.priority}
            </span>
          )}
          <span className="ml-auto text-[11px] text-muted-foreground/60">
            {relativeTime(task.updated_at)}
          </span>
        </div>

        {/* Title */}
        <h3 className="text-lg font-semibold text-foreground line-clamp-2 mb-2 flex-shrink-0">{task.title}</h3>

        {/* Description — full text, no clamp */}
        {task.description && (
          <p className="text-sm text-muted-foreground mb-3 leading-relaxed flex-shrink-0">{task.description}</p>
        )}

        {/* Properties row */}
        {(task.due_date || (task.comment_count && task.comment_count > 0)) && (
          <div className="flex items-center gap-3 flex-wrap mb-3 flex-shrink-0">
            {task.due_date && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <rect x="1" y="2" width="10" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M1 5h10" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M3.5 1v2M8.5 1v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
                {new Date(task.due_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            )}
            {!!task.comment_count && task.comment_count > 0 && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M1.5 2.5h9v6h-5l-2.5 2v-2h-1.5v-6z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                </svg>
                {task.comment_count}
              </span>
            )}
          </div>
        )}

        {/* Last AI message / activity */}
        {task.last_ai_message && (
          <div className="mb-3 flex-shrink-0 rounded-lg bg-muted/50 border border-border/50 px-3 py-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60 font-medium block mb-1">Last activity</span>
            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{task.last_ai_message}</p>
          </div>
        )}

        {/* Spacer */}
        <div className="flex-1 min-h-2" />

        {/* Artifacts + Suggestions — single row */}
        {hasArtifactsOrSuggestions && (
          <div className="flex-shrink-0 pt-3 border-t border-border/50">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60 font-medium mb-2 block">
              Artifacts
              {suggestions.length > 0 && (
                <span className="text-muted-foreground/40 ml-1">
                  · {suggestions.length} suggested
                </span>
              )}
            </span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {/* Generated artifacts */}
              {artifacts.slice(0, 4).map((a) => {
                const config = getArtifactTypeConfig(a)
                const preview = a.preview_content || a.content || {}
                const typeKey = a.artifact_type_key ?? a.artifact_type

                return (
                  <button
                    key={a.id}
                    onClick={(e) => {
                      e.stopPropagation()
                      onArtifactClick?.(a)
                    }}
                    className="w-44 flex-shrink-0 text-left p-2.5 rounded-lg border border-border/50 bg-background hover:border-border hover:shadow-sm transition-all group/artifact"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className={cn('w-6 h-6 rounded flex items-center justify-center text-sm flex-shrink-0', config.bg)}>
                        {config.icon}
                      </span>
                      <span className="text-xs font-medium text-foreground truncate group-hover/artifact:text-foreground/90">
                        {a.title}
                      </span>
                    </div>
                    <ArtifactPreview type={typeKey} content={preview} />
                  </button>
                )
              })}
              {artifacts.length > 4 && (
                <div className="w-12 flex-shrink-0 flex items-center justify-center text-xs text-muted-foreground">
                  +{artifacts.length - 4}
                </div>
              )}

              {/* Suggested artifacts — same row, dashed border + skeleton preview */}
              {suggestions.map((hint, i) => {
                const config = ARTIFACT_TYPE_CONFIG[hint.type] || ARTIFACT_TYPE_CONFIG.custom
                return (
                  <div
                    key={`hint-${hint.type}-${hint.title}-${i}`}
                    className="w-44 flex-shrink-0 p-2.5 rounded-lg border border-dashed border-border/60 bg-muted/10"
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={cn('w-6 h-6 rounded flex items-center justify-center text-sm flex-shrink-0 opacity-50', config.bg)}>
                        {config.icon}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground/70 truncate">{hint.title}</span>
                    </div>
                    <SuggestionSkeleton type={hint.type} />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
