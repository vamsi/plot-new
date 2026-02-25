// =============================================================================
// PLAN BRIEF ARTIFACTS
// Execution Kit gallery — rich artifact previews that look professional
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { SharedArtifact } from '@/types'

const TYPE_CONFIG: Record<string, { icon: string; bg: string; border: string; accent: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/8', border: 'border-emerald-500/15', accent: 'text-emerald-600 dark:text-emerald-400' },
  document: { icon: '📄', bg: 'bg-blue-500/8', border: 'border-blue-500/15', accent: 'text-blue-600 dark:text-blue-400' },
  checklist: { icon: '✅', bg: 'bg-amber-500/8', border: 'border-amber-500/15', accent: 'text-amber-600 dark:text-amber-400' },
  email: { icon: '✉️', bg: 'bg-purple-500/8', border: 'border-purple-500/15', accent: 'text-purple-600 dark:text-purple-400' },
  visual: { icon: '🎨', bg: 'bg-pink-500/8', border: 'border-pink-500/15', accent: 'text-pink-600 dark:text-pink-400' },
  code: { icon: '💻', bg: 'bg-indigo-500/8', border: 'border-indigo-500/15', accent: 'text-indigo-600 dark:text-indigo-400' },
  custom: { icon: '📎', bg: 'bg-gray-500/8', border: 'border-gray-500/15', accent: 'text-gray-600 dark:text-gray-400' },
}

interface BriefArtifactsProps {
  artifacts: SharedArtifact[]
}

export function BriefArtifacts({ artifacts }: BriefArtifactsProps) {
  const { ref, isVisible } = useScrollReveal()

  if (artifacts.length === 0) return null

  // Select top diverse artifacts (max 12)
  const typesSeen = new Set<string>()
  const selected: SharedArtifact[] = []
  for (const a of artifacts) {
    if (selected.length >= 12) break
    if (!typesSeen.has(a.artifact_type)) {
      typesSeen.add(a.artifact_type)
      selected.push(a)
    }
  }
  for (const a of artifacts) {
    if (selected.length >= 12) break
    if (!selected.find(d => d.id === a.id)) {
      selected.push(a)
    }
  }

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-14">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <h2 className="brief-section-heading">Execution Kit</h2>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary tabular-nums">
              {artifacts.length}
            </span>
          </div>
          {artifacts.length > selected.length && (
            <span className="text-xs text-muted-foreground font-medium">
              +{artifacts.length - selected.length} more artifacts
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {selected.map((artifact, i) => (
            <ArtifactCard key={artifact.id} artifact={artifact} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}

function ArtifactCard({ artifact, index }: { artifact: SharedArtifact; index: number }) {
  const artifactTypeKey = artifact.artifact_type_key ?? artifact.artifact_type
  const config = TYPE_CONFIG[artifactTypeKey] || TYPE_CONFIG.custom
  const preview = artifact.preview_content || artifact.content || {}

  return (
    <div
      className={cn(
        'brief-card p-5 hover:shadow-md transition-all group',
        'bg-gradient-to-br from-transparent',
      )}
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <div className={cn(
          'w-10 h-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0',
          'shadow-xs border',
          config.bg, config.border,
        )}>
          {config.icon}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-foreground truncate group-hover:text-primary transition-colors">
            {artifact.title}
          </h4>
          <span className={cn('text-xs font-medium', config.accent)}>
            {artifact.type_label || artifact.artifact_type}
          </span>
        </div>
      </div>

      {/* Type-specific preview */}
      <ArtifactPreview type={artifactTypeKey} content={preview} />
    </div>
  )
}

function ArtifactPreview({ type, content }: { type: string; content: Record<string, unknown> }) {
  switch (type) {
    case 'spreadsheet': {
      const headers = (content.headers as string[]) || []
      const rows = (content.rows as string[][]) || []
      if (headers.length === 0 && rows.length === 0) return null
      return (
        <div className="mt-3 overflow-hidden rounded-lg border border-border/60 text-[11px]">
          {headers.length > 0 && (
            <div className="flex bg-muted/40 border-b border-border/60">
              {headers.slice(0, 3).map((h, i) => (
                <div key={i} className="px-2.5 py-1.5 font-semibold text-foreground/70 truncate flex-1">{String(h)}</div>
              ))}
              {headers.length > 3 && (
                <div className="px-2 py-1.5 text-muted-foreground/50 flex-shrink-0">+{headers.length - 3}</div>
              )}
            </div>
          )}
          {rows.slice(0, 2).map((row, ri) => (
            <div key={ri} className="flex border-b border-border/40 last:border-0">
              {(Array.isArray(row) ? row : []).slice(0, 3).map((cell, ci) => (
                <div key={ci} className="px-2.5 py-1.5 text-muted-foreground truncate flex-1">{String(cell)}</div>
              ))}
            </div>
          ))}
          {rows.length > 2 && (
            <div className="px-2.5 py-1 text-[10px] text-muted-foreground/50 bg-muted/20">
              {rows.length - 2} more row{rows.length - 2 !== 1 ? 's' : ''}
            </div>
          )}
        </div>
      )
    }
    case 'checklist': {
      const items = (content.items as Array<{ text?: string; title?: string; checked?: boolean; category?: string }>) || []
      if (items.length === 0) return null
      const checked = items.filter(i => i.checked).length
      return (
        <div className="mt-3">
          {/* Progress */}
          <div className="flex items-center gap-2 mb-2">
            <div className="flex-1 h-1.5 rounded-full bg-border/60 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${items.length > 0 ? (checked / items.length) * 100 : 0}%` }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground font-medium tabular-nums">{checked}/{items.length}</span>
          </div>
          <div className="space-y-1">
            {items.slice(0, 3).map((item, i) => (
              <div key={i} className="flex items-center gap-2 text-[11px]">
                <div className={cn(
                  'w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center',
                  item.checked ? 'bg-emerald-500 border-emerald-500' : 'border-border/80',
                )}>
                  {item.checked && (
                    <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  )}
                </div>
                <span className={cn('text-muted-foreground truncate', item.checked && 'line-through opacity-60')}>
                  {item.title || item.text || ''}
                </span>
              </div>
            ))}
            {items.length > 3 && <span className="text-[10px] text-muted-foreground/50 pl-5 font-medium">+{items.length - 3} more</span>}
          </div>
        </div>
      )
    }
    case 'document': {
      const sections = (content.sections as Array<{ heading?: string; content?: string }>) || []
      if (sections.length === 0) return null
      return (
        <div className="mt-3 space-y-1.5">
          {sections.slice(0, 3).map((s, i) => (
            <div key={i} className="flex items-start gap-2 text-[11px]">
              <div className="w-1 h-1 rounded-full bg-blue-500/60 mt-1.5 flex-shrink-0" />
              <span className="text-muted-foreground truncate font-medium">{s.heading || ''}</span>
            </div>
          ))}
          {sections.length > 3 && (
            <span className="text-[10px] text-muted-foreground/50 pl-3 font-medium">+{sections.length - 3} sections</span>
          )}
        </div>
      )
    }
    case 'email': {
      const subject = String(content.subject || '')
      const to = String(content.to || '')
      const body = String(content.body || content.body_preview || '')
      return (
        <div className="mt-3 rounded-lg border border-border/60 overflow-hidden text-[11px]">
          <div className="px-3 py-2 bg-muted/30 border-b border-border/40">
            {subject && <p className="font-semibold text-foreground/80 truncate">{subject}</p>}
            {to && <p className="text-muted-foreground/60 truncate mt-0.5 text-[10px]">To: {to}</p>}
          </div>
          {body && (
            <p className="text-muted-foreground line-clamp-2 px-3 py-2 leading-relaxed">{body.slice(0, 120)}</p>
          )}
        </div>
      )
    }
    case 'code': {
      const filename = String(content.filename || '')
      const language = String(content.language || '')
      const code = String(content.content || '')
      return (
        <div className="mt-3 rounded-lg border border-border/60 overflow-hidden text-[11px]">
          {filename && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/30 border-b border-border/40">
              <span className="font-mono text-muted-foreground truncate">{filename}</span>
              {language && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground/70 uppercase font-bold flex-shrink-0">
                  {language}
                </span>
              )}
            </div>
          )}
          {code && (
            <div className="px-3 py-2 font-mono text-[10px] text-muted-foreground/80 line-clamp-3 bg-muted/10">
              {code.slice(0, 200)}
            </div>
          )}
        </div>
      )
    }
    default:
      return null
  }
}
