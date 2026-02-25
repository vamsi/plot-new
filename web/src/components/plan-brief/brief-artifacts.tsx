// =============================================================================
// PLAN BRIEF ARTIFACTS
// Beautiful gallery of generated artifacts with previews
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { SharedArtifact } from '@/types'

const TYPE_CONFIG: Record<string, { icon: string; bg: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10' },
  document: { icon: '📄', bg: 'bg-blue-500/10' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10' },
  email: { icon: '✉️', bg: 'bg-purple-500/10' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10' },
  code: { icon: '💻', bg: 'bg-indigo-500/10' },
  custom: { icon: '📎', bg: 'bg-gray-500/10' },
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
      <div className="brief-container py-12">
        <div className="flex items-center justify-between mb-8">
          <h2 className="brief-section-heading">Execution Kit</h2>
          {artifacts.length > selected.length && (
            <span className="text-xs text-muted-foreground">
              +{artifacts.length - selected.length} more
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
      className="brief-card p-5 hover:shadow-md transition-all"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0', config.bg)}>
          {config.icon}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold text-foreground truncate">{artifact.title}</h4>
          <span className="text-xs text-muted-foreground">{artifact.type_label || artifact.artifact_type}</span>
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
