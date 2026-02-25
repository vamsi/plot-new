// =============================================================================
// ARTIFACTS GALLERY DIALOG
// Full-screen modal to browse, filter, and open all artifacts across a plot
// =============================================================================

import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ArtifactEditorModal } from '@/components/task-detail/artifact-editor-modal'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { Search } from 'lucide-react'
import type { Task, Artifact } from '@/types'

// =============================================================================
// TYPE CONFIG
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

const FILTER_TYPES = [
  { key: 'all', label: 'All' },
  { key: 'spreadsheet', label: 'Spreadsheet' },
  { key: 'document', label: 'Document' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'email', label: 'Email' },
  { key: 'code', label: 'Code' },
  { key: 'visual', label: 'Visual' },
] as const

// =============================================================================
// PREVIEW COMPONENT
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
// COMPONENT
// =============================================================================

interface ArtifactsGalleryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
  tasks: Task[]
}

export function ArtifactsGalleryDialog({ open, onOpenChange, plotId, tasks }: ArtifactsGalleryDialogProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [openArtifact, setOpenArtifact] = useState<Artifact | null>(null)

  // Build taskId → taskTitle map
  const taskMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of tasks) {
      map.set(t.id, t.title)
    }
    return map
  }, [tasks])

  // Fetch artifacts when dialog opens
  useEffect(() => {
    if (!open) return
    setLoading(true)
    api.getPlotArtifacts(plotId)
      .then(setArtifacts)
      .catch(() => setArtifacts([]))
      .finally(() => setLoading(false))
  }, [open, plotId])

  // Reset filters when dialog closes
  useEffect(() => {
    if (!open) {
      setFilter('all')
      setSearch('')
      setOpenArtifact(null)
    }
  }, [open])

  // Filtered artifacts
  const filtered = useMemo(() => {
    let result = artifacts
    if (filter !== 'all') {
      result = result.filter(a => a.artifact_type === filter)
    }
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(a =>
        a.title.toLowerCase().includes(q) ||
        (a.type_label || '').toLowerCase().includes(q)
      )
    }
    return result
  }, [artifacts, filter, search])

  // Count per type for badges
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const a of artifacts) {
      counts[a.artifact_type] = (counts[a.artifact_type] || 0) + 1
    }
    return counts
  }, [artifacts])

  return (
    <>
      <Dialog open={open && !openArtifact} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-5xl h-[85vh] flex flex-col gap-0 p-0">
          {/* Header */}
          <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3">
            <DialogTitle className="text-base font-semibold">Artifacts</DialogTitle>
            <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {artifacts.length}
            </span>
            {/* Search */}
            <div className="ml-auto relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search artifacts..."
                className="pl-8 pr-3 py-1.5 text-xs bg-muted/50 border border-border rounded-md w-52 outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          </div>

          {/* Filter chips */}
          <div className="px-5 pb-3 flex items-center gap-1.5 flex-wrap">
            {FILTER_TYPES.map(({ key, label }) => {
              const count = key === 'all' ? artifacts.length : (typeCounts[key] || 0)
              if (key !== 'all' && count === 0) return null
              return (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs font-medium transition-colors',
                    filter === key
                      ? 'bg-foreground text-background'
                      : 'bg-muted text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                  <span className="ml-1 opacity-60">{count}</span>
                </button>
              )
            })}
          </div>

          {/* Grid */}
          <ScrollArea className="flex-1 px-5 pb-5">
            {loading ? (
              <div className="flex items-center justify-center h-40 text-sm text-muted-foreground">
                <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2" />
                Loading artifacts...
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-sm text-muted-foreground">
                <span className="text-2xl mb-2">📦</span>
                {artifacts.length === 0 ? 'No artifacts yet' : 'No matching artifacts'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filtered.map((artifact) => {
                  const artifactTypeKey = artifact.artifact_type_key ?? artifact.artifact_type
                  const config = TYPE_CONFIG[artifactTypeKey] || TYPE_CONFIG.custom
                  const preview = artifact.preview_content || artifact.content || {}
                  const taskName = taskMap.get(artifact.task_id)

                  return (
                    <button
                      key={artifact.id}
                      onClick={() => setOpenArtifact(artifact)}
                      className="text-left p-4 rounded-lg border border-border bg-background hover:border-foreground/20 hover:shadow-sm transition-all group"
                    >
                      {/* Header */}
                      <div className="flex items-start gap-3 mb-2">
                        <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0', config.bg)}>
                          {config.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-medium text-foreground truncate group-hover:text-foreground/90">
                            {artifact.title}
                          </h4>
                          <span className="text-[11px] text-muted-foreground">
                            {artifact.type_label || artifact.artifact_type}
                          </span>
                        </div>
                      </div>

                      {/* Preview */}
                      <ArtifactPreview type={artifactTypeKey} content={preview} />

                      {/* Parent task */}
                      {taskName && (
                        <p className="mt-2 text-[10px] text-muted-foreground/60 truncate">
                          {taskName}
                        </p>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Artifact Editor Modal (rendered on top) */}
      {openArtifact && (
        <ArtifactEditorModal
          artifact={openArtifact}
          open={!!openArtifact}
          onClose={() => setOpenArtifact(null)}
        />
      )}
    </>
  )
}
