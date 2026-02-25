// =============================================================================
// OUTLINE ARTIFACTS
// Gallery of AI-generated artifact previews with type badges
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'
import type { SharedArtifact } from '@/types'

// =============================================================================
// TYPE CONFIG (emoji icons + subtle background colors)
// =============================================================================

const TYPE_CONFIG: Record<string, { icon: string; bg: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10' },
  document: { icon: '📄', bg: 'bg-blue-500/10' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10' },
  email: { icon: '✉️', bg: 'bg-purple-500/10' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10' },
  code: { icon: '💻', bg: 'bg-indigo-500/10' },
  custom: { icon: '📎', bg: 'bg-gray-500/10' },
}

// =============================================================================
// ARTIFACT PREVIEW RENDERERS
// =============================================================================

function ArtifactPreview({ type, content }: { type: string; content: Record<string, unknown> }) {
  switch (type) {
    case 'spreadsheet': {
      const headers = (content.headers as string[]) || []
      const rows = (content.rows as string[][]) || []
      if (headers.length === 0 && rows.length === 0) return null
      return (
        <div className="mt-2 overflow-hidden rounded border border-border text-[11px]">
          {headers.length > 0 && (
            <div className="flex bg-muted/50 border-b border-border">
              {headers.slice(0, 3).map((h, i) => (
                <div key={i} className="px-2 py-1 font-medium text-muted-foreground truncate flex-1">{String(h)}</div>
              ))}
            </div>
          )}
          {rows.slice(0, 2).map((row, ri) => (
            <div key={ri} className="flex border-b border-border last:border-0">
              {(Array.isArray(row) ? row : []).slice(0, 3).map((cell, ci) => (
                <div key={ci} className="px-2 py-1 text-muted-foreground truncate flex-1">{String(cell)}</div>
              ))}
            </div>
          ))}
        </div>
      )
    }
    case 'checklist': {
      const items = (content.items as Array<{ text?: string; title?: string; checked?: boolean }>) || []
      return (
        <div className="mt-2 space-y-1">
          {items.slice(0, 3).map((item, i) => (
            <div key={i} className="flex items-center gap-2 text-[11px]">
              <div className={cn(
                'w-3 h-3 rounded-sm border flex-shrink-0',
                item.checked ? 'bg-green-500 border-green-500' : 'border-border',
              )} />
              <span className={cn('text-muted-foreground truncate', item.checked && 'line-through')}>
                {item.title || item.text || ''}
              </span>
            </div>
          ))}
          {items.length > 3 && <span className="text-[10px] text-muted-foreground/60">+{items.length - 3} more</span>}
        </div>
      )
    }
    case 'document': {
      const sections = (content.sections as Array<{ content?: string }>) || []
      const text = sections[0]?.content || ''
      if (!text) return null
      return <p className="mt-2 text-[11px] text-muted-foreground line-clamp-3 leading-relaxed">{text.slice(0, 150)}</p>
    }
    case 'code': {
      const code = String(content.content || '')
      const filename = String(content.filename || '')
      return (
        <div className="mt-2">
          {filename && <span className="text-[10px] text-muted-foreground font-mono">{filename}</span>}
          <pre className="text-[10px] text-muted-foreground font-mono bg-muted/50 rounded p-1.5 mt-0.5 overflow-hidden line-clamp-3">
            {code.slice(0, 150)}
          </pre>
        </div>
      )
    }
    case 'email': {
      const subject = String(content.subject || '')
      const body = String(content.body || '')
      return (
        <div className="mt-2 text-[11px]">
          {subject && <p className="font-medium text-foreground truncate">{subject}</p>}
          <p className="text-muted-foreground line-clamp-2 mt-0.5">{body.slice(0, 100)}</p>
        </div>
      )
    }
    default:
      return null
  }
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface OutlineArtifactsProps {
  artifacts: SharedArtifact[]
  totalCount: number
  onSwitchToViews?: () => void
  animated?: boolean
}

export function OutlineArtifacts({
  artifacts,
  totalCount,
  onSwitchToViews,
  animated = true,
}: OutlineArtifactsProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (artifacts.length === 0) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="outline-section pb-8">
        <div className="flex items-center justify-between mb-5">
          <h2 className="outline-heading">
            Key Artifacts
          </h2>
          {totalCount > artifacts.length && onSwitchToViews && (
            <button
              onClick={onSwitchToViews}
              className="text-xs text-primary hover:underline"
            >
              View all {totalCount} artifacts
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {artifacts.map(artifact => {
            const artifactTypeKey = artifact.artifact_type_key ?? artifact.artifact_type
            const config = TYPE_CONFIG[artifactTypeKey] || TYPE_CONFIG.custom
            const preview = artifact.preview_content || artifact.content || {}

            return (
              <div
                key={artifact.id}
                className="outline-card p-4 hover:shadow-sm transition-all"
              >
                {/* Header with emoji type badge */}
                <div className="flex items-start gap-3 mb-2">
                  <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center text-base flex-shrink-0', config.bg)}>
                    {config.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-medium text-foreground truncate">
                      {artifact.title}
                    </h4>
                    <span className="text-xs text-muted-foreground">
                      {artifact.type_label || artifact.artifact_type}
                    </span>
                  </div>
                </div>

                {/* Type-specific preview */}
                <ArtifactPreview type={artifactTypeKey} content={preview} />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
