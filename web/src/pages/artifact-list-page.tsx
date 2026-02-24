// =============================================================================
// ARTIFACT LIST PAGE
// Grid of all artifacts across all user's plots, grouped by plot
// =============================================================================

import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { FileText, Loader2 } from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { api } from '@/lib/api'
import { ARTIFACT_ICONS } from '@/constants'
import type { ArtifactIconType } from '@/constants'
import { extractText } from '@/components/task-detail/artifact-editor-modal'
import type { ArtifactListItem } from '@/types'

// =============================================================================
// MINI PREVIEWS (same pattern as artifact-grid.tsx)
// =============================================================================

function TextPreview({ content }: { content: Record<string, unknown> | undefined }) {
  const text = extractText(content)
  if (!text) return <span className="text-muted-foreground/50 italic text-[11px]">Empty</span>
  return (
    <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
      {text}
    </p>
  )
}

function ChecklistPreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content || !Array.isArray(content.items)) return <TextPreview content={content} />
  const items = content.items as { text?: string; title?: string; checked?: boolean }[]
  const displayed = items.slice(0, 3)
  const checkedCount = items.filter(i => i.checked).length
  return (
    <div className="space-y-1">
      {displayed.map((item, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div className={`w-3 h-3 rounded-sm border flex-shrink-0 flex items-center justify-center ${item.checked ? 'bg-primary border-primary' : 'border-muted-foreground/30'}`}>
            {item.checked && (
              <svg width="8" height="8" viewBox="0 0 12 12" fill="none" className="text-white">
                <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            )}
          </div>
          <span className={`text-[11px] truncate ${item.checked ? 'text-muted-foreground line-through' : 'text-muted-foreground'}`}>
            {item.text ?? item.title}
          </span>
        </div>
      ))}
      {items.length > 3 && (
        <span className="text-[10px] text-muted-foreground/60">{checkedCount}/{items.length} complete</span>
      )}
    </div>
  )
}

function TablePreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content || !Array.isArray(content.headers) || !Array.isArray(content.rows)) return <TextPreview content={content} />
  const headers = (content.headers as string[]).slice(0, 3)
  const rows = (content.rows as string[][]).slice(0, 2)
  const totalRows = (content.total_rows as number) ?? (content.rows as string[][]).length
  return (
    <div className="space-y-1">
      <div className="overflow-hidden rounded border border-border/50">
        <div className="flex bg-muted/30">
          {headers.map((h, i) => (
            <span key={i} className="flex-1 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground truncate">{h}</span>
          ))}
        </div>
        {rows.map((row, ri) => (
          <div key={ri} className="flex border-t border-border/30">
            {row.slice(0, 3).map((cell, ci) => (
              <span key={ci} className="flex-1 px-1.5 py-0.5 text-[10px] text-muted-foreground truncate">{cell}</span>
            ))}
          </div>
        ))}
      </div>
      {totalRows > 2 && (
        <span className="text-[10px] text-muted-foreground/60">{totalRows} rows</span>
      )}
    </div>
  )
}

// =============================================================================
// ARTIFACT TILE
// =============================================================================

function ArtifactTile({ artifact }: { artifact: ArtifactListItem }) {
  const iconKey = (artifact.artifact_type.charAt(0).toUpperCase() + artifact.artifact_type.slice(1)) as ArtifactIconType
  const Icon = ARTIFACT_ICONS[iconKey] || ARTIFACT_ICONS.Document
  const previewContent = artifact.preview_content

  let Preview: React.ReactNode = null
  switch (artifact.artifact_type) {
    case 'checklist':
      if (previewContent && Array.isArray(previewContent.items)) {
        Preview = <ChecklistPreview content={previewContent} />
      }
      break
    case 'spreadsheet':
      if (previewContent && Array.isArray(previewContent.headers)) {
        Preview = <TablePreview content={previewContent} />
      }
      break
    default: {
      const previewText = extractText(previewContent)
      if (previewText) {
        Preview = (
          <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
            {previewText}
          </p>
        )
      }
    }
  }

  return (
    <Link
      to={`/artifacts/${artifact.id}`}
      className="text-left w-full rounded-lg border border-border hover:border-primary/30 hover:bg-muted/30 transition-colors p-3 flex flex-col gap-2 h-[160px]"
    >
      {/* Top: icon + type */}
      <div className="flex items-center gap-1.5">
        <Icon size={13} style={{ color: artifact.type_color || '#6B7280' }} className="flex-shrink-0" />
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider truncate">
          {artifact.type_label || artifact.artifact_type}
        </span>
      </div>

      {/* Title */}
      <div className="text-xs font-medium text-foreground line-clamp-2">
        {artifact.title}
      </div>

      {/* Preview */}
      {Preview && (
        <div className="flex-1 overflow-hidden">
          {Preview}
        </div>
      )}

      {/* Context: task title */}
      <div className="text-[10px] text-muted-foreground/60 truncate mt-auto">
        {artifact.task_title}
      </div>
    </Link>
  )
}

// =============================================================================
// PAGE
// =============================================================================

export function ArtifactListPage() {
  const location = useLocation()
  const [artifacts, setArtifacts] = useState<ArtifactListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.getAllArtifacts({ limit: 200 })
      .then(setArtifacts)
      .catch((e) => setError(e.message || 'Failed to load artifacts'))
      .finally(() => setLoading(false))
  }, [])

  // Scroll to plot group when hash is present (after data loads)
  useEffect(() => {
    if (loading || !location.hash) return
    const el = document.getElementById(location.hash.slice(1))
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [loading, location.hash])

  // Group by plot
  const grouped = artifacts.reduce<Record<string, { plotName: string; plotId: string; items: ArtifactListItem[] }>>((acc, a) => {
    if (!acc[a.plot_id]) {
      acc[a.plot_id] = { plotName: a.plot_name, plotId: a.plot_id, items: [] }
    }
    acc[a.plot_id].items.push(a)
    return acc
  }, {})

  const plotGroups = Object.values(grouped)

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Artifacts</h1>
          <p className="text-muted-foreground">All artifacts across your plots</p>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center h-48 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-48 text-sm text-destructive">
            {error}
          </div>
        ) : artifacts.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
            <FileText className="w-8 h-8" />
            <p className="text-sm">No artifacts yet</p>
            <p className="text-xs">Artifacts you create in your plots will appear here.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {plotGroups.map((group) => (
              <div key={group.plotId} id={`plot-${group.plotId}`}>
                <div className="flex items-center gap-2 mb-3">
                  <Link
                    to={`/plots/${group.plotId}`}
                    className="text-sm font-medium text-foreground hover:text-primary transition-colors"
                  >
                    {group.plotName}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {group.items.length} artifact{group.items.length !== 1 ? 's' : ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {group.items.map((artifact) => (
                    <ArtifactTile key={artifact.id} artifact={artifact} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
