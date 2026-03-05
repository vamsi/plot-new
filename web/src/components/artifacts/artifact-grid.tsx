// =============================================================================
// ARTIFACT GRID
// Inline grid of artifact tiles with rich type-appropriate mini previews
// =============================================================================

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { ARTIFACT_ICONS } from '@/constants'
import type { ArtifactIconType } from '@/constants'
import { extractText } from '@/lib/artifact-text'
import { ArtifactEditorModal } from './artifact-editor-modal'
import { ReviewPopover } from '@/components/task-detail/review-popover'
import { SparkIcon } from '@/components/icons'
import { api } from '@/lib/api'
import { ARTIFACT_TYPE_CONFIG } from './artifact-type-config'
import { Loader2, AlertCircle } from 'lucide-react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from '@/components/ui/tooltip'
import type { Artifact, ReviewResult } from '@/types'

// =============================================================================
// TYPE ACCENT COLORS — gives each artifact type a distinct visual identity
// =============================================================================

const TYPE_ACCENTS: Record<string, { bg: string; border: string }> = {
  spreadsheet: { bg: 'bg-emerald-500/5', border: 'border-emerald-500/10' },
  document: { bg: 'bg-blue-500/5', border: 'border-blue-500/10' },
  checklist: { bg: 'bg-amber-500/5', border: 'border-amber-500/10' },
  email: { bg: 'bg-purple-500/5', border: 'border-purple-500/10' },
  visual: { bg: 'bg-pink-500/5', border: 'border-pink-500/10' },
  code: { bg: 'bg-indigo-500/5', border: 'border-indigo-500/10' },
}

// =============================================================================
// MINI PREVIEWS
// =============================================================================

function TextPreview({ content }: { content: Record<string, unknown> | undefined }) {
  const text = extractText(content)
  if (!text) return <span className="text-muted-foreground/40 italic text-[11px]">Empty</span>
  return (
    <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
      {text}
    </p>
  )
}

function ChecklistPreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content || !Array.isArray(content.items)) return <TextPreview content={content} />
  const items = (content.items as { text?: string; title?: string; checked?: boolean }[])
  const displayed = items.slice(0, 3)
  const checkedCount = items.filter(i => i.checked).length

  return (
    <div className="space-y-1">
      {/* Progress bar */}
      <div className="flex items-center gap-1.5 mb-1">
        <div className="flex-1 h-1 rounded-full bg-border/50 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${items.length > 0 ? (checkedCount / items.length) * 100 : 0}%` }}
          />
        </div>
        <span className="text-[9px] text-muted-foreground/60 tabular-nums font-medium">{checkedCount}/{items.length}</span>
      </div>
      {displayed.map((item, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div className={cn(
            'w-3 h-3 rounded-sm border flex-shrink-0 flex items-center justify-center',
            item.checked ? 'bg-emerald-500 border-emerald-500' : 'border-muted-foreground/25',
          )}>
            {item.checked && (
              <svg width="8" height="8" viewBox="0 0 12 12" fill="none" className="text-white">
                <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            )}
          </div>
          <span className={cn(
            'text-[11px] truncate',
            item.checked ? 'text-muted-foreground/50 line-through' : 'text-muted-foreground',
          )}>
            {item.text ?? item.title}
          </span>
        </div>
      ))}
      {items.length > 3 && (
        <span className="text-[10px] text-muted-foreground/50 pl-4">+{items.length - 3} more</span>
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
      <div className="overflow-hidden rounded-md border border-border/40">
        <div className="flex bg-muted/40 border-b border-border/40">
          {headers.map((h, i) => (
            <span key={i} className="flex-1 px-1.5 py-1 text-[10px] font-semibold text-foreground/60 truncate">{h}</span>
          ))}
        </div>
        {rows.map((row, ri) => (
          <div key={ri} className="flex border-b border-border/20 last:border-0">
            {row.slice(0, 3).map((cell, ci) => (
              <span key={ci} className="flex-1 px-1.5 py-0.5 text-[10px] text-muted-foreground truncate">{cell}</span>
            ))}
          </div>
        ))}
      </div>
      {totalRows > 2 && (
        <span className="text-[10px] text-muted-foreground/50 font-medium">{totalRows} rows total</span>
      )}
    </div>
  )
}

function EmailPreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content || typeof content.subject !== 'string') return <TextPreview content={content} />
  const bodyPreview = (content.body_preview as string) ?? (typeof content.body === 'string' ? content.body.slice(0, 80) : '')

  return (
    <div className="space-y-0.5">
      <div className="rounded-md border border-border/40 overflow-hidden">
        <div className="px-2 py-1 bg-muted/30 border-b border-border/30">
          <p className="text-[10px] font-semibold text-foreground/70 truncate">{content.subject}</p>
          {typeof content.to === 'string' && (
            <p className="text-[9px] text-muted-foreground/50 truncate">To: {content.to}</p>
          )}
        </div>
        {bodyPreview && (
          <p className="text-[10px] text-muted-foreground/60 line-clamp-1 px-2 py-1">{bodyPreview}</p>
        )}
      </div>
    </div>
  )
}

function CodePreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content) return <TextPreview content={content} />
  const filename = content.filename as string | undefined
  const language = content.language as string | undefined
  const previewLines = (content.preview_lines as string[]) ?? (typeof content.content === 'string' ? content.content.split('\n').slice(0, 3) : [])

  return (
    <div className="space-y-1">
      <div className="rounded-md border border-border/40 overflow-hidden">
        {filename && (
          <div className="flex items-center gap-1.5 px-2 py-0.5 bg-muted/30 border-b border-border/30">
            <span className="text-[9px] font-mono text-muted-foreground/70 truncate">{filename}</span>
            {language && (
              <span className="text-[8px] text-muted-foreground/40 uppercase font-bold flex-shrink-0">{language}</span>
            )}
          </div>
        )}
        {previewLines.length > 0 && (
          <pre className="text-[9px] font-mono text-muted-foreground/50 leading-tight line-clamp-2 whitespace-pre overflow-hidden px-2 py-1 bg-muted/10">
            {previewLines.join('\n')}
          </pre>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// ARTIFACT TILE
// =============================================================================

function ArtifactTile({ artifact, onClick, onReview }: { artifact: Artifact; onClick: () => void; onReview: (id: string) => void }) {
  const iconKey = (artifact.artifact_type.charAt(0).toUpperCase() + artifact.artifact_type.slice(1)) as ArtifactIconType
  const Icon = ARTIFACT_ICONS[iconKey] || ARTIFACT_ICONS.Document
  const previewContent = artifact.preview_content ?? artifact.content
  const accent = TYPE_ACCENTS[artifact.artifact_type]

  // Use type-specific preview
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
    case 'email':
      if (previewContent && typeof previewContent.subject === 'string') {
        Preview = <EmailPreview content={previewContent} />
      }
      break
    case 'code':
      if (previewContent && (previewContent.filename || previewContent.content)) {
        Preview = <CodePreview content={previewContent} />
      }
      break
  }

  // Fallback: show text snippet if we have content
  if (!Preview) {
    const previewText = extractText(previewContent)
    if (previewText) {
      Preview = (
        <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
          {previewText}
        </p>
      )
    }
  }

  return (
    <div className="relative group">
      {/* Review button — visible on hover */}
      <button
        onClick={(e) => { e.stopPropagation(); onReview(artifact.id) }}
        className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 p-1 rounded-md bg-background/90 border border-border hover:bg-muted transition-all shadow-xs"
        title="AI Review"
      >
        <SparkIcon size={12} />
      </button>
      <button
        onClick={onClick}
        className={cn(
          'text-left w-full rounded-xl border hover:border-primary/30 hover:shadow-sm',
          'transition-all p-3.5 flex flex-col gap-2 h-[150px]',
          accent ? cn(accent.bg, accent.border) : 'border-border bg-card',
        )}
      >
      {/* Top: icon + type */}
      <div className="flex items-center gap-1.5">
        <Icon size={13} style={{ color: artifact.type_color || '#6B7280' }} className="flex-shrink-0" />
        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
          {artifact.type_label || artifact.artifact_type}
        </span>
      </div>

      {/* Title — right below the type label, wraps up to 2 lines */}
      <div className="text-xs font-semibold text-foreground line-clamp-2">
        {artifact.title}
      </div>

      {/* Preview — fills remaining space */}
      {Preview && (
        <div className="flex-1 overflow-hidden">
          {Preview}
        </div>
      )}
      </button>
    </div>
  )
}

// =============================================================================
// HINT TILE — dashed ghost card for suggested artifacts
// =============================================================================

function HintTile({
  hint,
  isGenerating,
  disabled,
  onClick,
}: {
  hint: { type: string; title: string }
  isGenerating: boolean
  disabled: boolean
  onClick: () => void
}) {
  const config = ARTIFACT_TYPE_CONFIG[hint.type] || ARTIFACT_TYPE_CONFIG.custom

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'text-left w-full rounded-xl border border-dashed p-3.5 flex flex-col gap-2 h-[150px] transition-all',
        isGenerating
          ? 'border-primary/40 bg-primary/5 opacity-80'
          : 'border-border/60 bg-muted/20 opacity-60 hover:opacity-90 hover:border-primary/40 hover:bg-primary/5',
        disabled && !isGenerating && 'cursor-not-allowed',
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn('w-6 h-6 rounded-md flex items-center justify-center text-sm flex-shrink-0', isGenerating ? config.bg : ['opacity-60', config.bg])}>
          {isGenerating ? <Loader2 size={13} className="animate-spin text-primary" /> : config.icon}
        </span>
        <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider truncate">
          {hint.type}
        </span>
      </div>
      <div className="text-xs font-semibold text-muted-foreground line-clamp-2">
        {hint.title}
      </div>
      <div className="flex-1" />
      <p className="text-[10px] text-muted-foreground/50">
        {isGenerating ? 'Generating...' : 'Click to generate'}
      </p>
    </button>
  )
}

// =============================================================================
// GENERATION STATUS TILE — pending/generating/failed placeholder artifacts
// =============================================================================

function GenerationStatusTile({ artifact }: { artifact: Artifact }) {
  const config = ARTIFACT_TYPE_CONFIG[artifact.artifact_type] || ARTIFACT_TYPE_CONFIG.custom
  const status = artifact.generation_status

  return (
    <div
      className={cn(
        'text-left w-full rounded-xl border border-dashed p-3.5 flex flex-col gap-2 h-[150px] transition-all',
        status === 'pending' && 'border-border/60 bg-muted/20 opacity-50',
        status === 'generating' && 'border-primary/40 bg-primary/5 opacity-80',
        status === 'failed' && 'border-destructive/30 bg-destructive/5 opacity-70',
        status === 'cancelled' && 'border-muted-foreground/20 bg-muted/10 opacity-40',
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn('w-6 h-6 rounded-md flex items-center justify-center text-sm flex-shrink-0', config.bg)}>
          {status === 'generating' ? (
            <Loader2 size={13} className="animate-spin text-primary" />
          ) : status === 'failed' ? (
            <AlertCircle size={13} className="text-destructive" />
          ) : (
            config.icon
          )}
        </span>
        <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider truncate">
          {artifact.type_label || artifact.artifact_type}
        </span>
      </div>
      <div className="text-xs font-semibold text-muted-foreground line-clamp-2">
        {artifact.title}
      </div>
      <div className="flex-1" />
      {status === 'pending' && (
        <p className="text-[10px] text-muted-foreground/50">Queued</p>
      )}
      {status === 'generating' && (
        <p className="text-[10px] text-primary/70">Generating...</p>
      )}
      {status === 'failed' && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <p className="text-[10px] text-destructive cursor-help truncate">
                Failed{artifact.generation_error_code ? ` (${artifact.generation_error_code})` : ''}
              </p>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs">
              <p className="text-xs">{artifact.generation_error || 'Generation failed'}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      {status === 'cancelled' && (
        <p className="text-[10px] text-muted-foreground/50">Cancelled</p>
      )}
    </div>
  )
}

// =============================================================================
// COMPONENT
// =============================================================================

interface ArtifactGridProps {
  artifacts: Artifact[]
  taskId: string
  hints?: Array<{ type: string; title: string }>
  generatingHints?: Set<string>
  onGenerateHint?: (hint: { type: string; title: string }) => void
}

export function ArtifactGrid({
  artifacts,
  hints,
  generatingHints,
  onGenerateHint,
}: ArtifactGridProps) {
  const [openArtifact, setOpenArtifact] = useState<Artifact | null>(null)
  const [reviewArtifactId, setReviewArtifactId] = useState<string | null>(null)
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null)
  const [reviewLoading, setReviewLoading] = useState(false)

  const handleReview = async (artifactId: string) => {
    setReviewArtifactId(artifactId)
    setReviewResult(null)
    setReviewLoading(true)
    try {
      const result = await api.reviewArtifact(artifactId)
      setReviewResult(result)
    } catch {
      setReviewArtifactId(null)
    } finally {
      setReviewLoading(false)
    }
  }

  // Split artifacts: completed/no-status vs in-progress generation statuses
  const completedArtifacts = artifacts.filter(a =>
    !a.generation_status || a.generation_status === 'completed'
  )
  const generatingArtifacts = artifacts.filter(a =>
    a.generation_status && a.generation_status !== 'completed'
  )

  // Filter out hints that already have placeholder artifacts
  const placeholderTitles = new Set(generatingArtifacts.map(a => a.title))
  const filteredHints = hints?.filter(h => !placeholderTitles.has(h.title))

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {completedArtifacts.map((artifact) => (
          <ReviewPopover
            key={artifact.id}
            result={reviewArtifactId === artifact.id ? reviewResult : null}
            loading={reviewArtifactId === artifact.id && reviewLoading}
            open={reviewArtifactId === artifact.id}
            onOpenChange={(open) => { if (!open) setReviewArtifactId(null) }}
            trigger={
              <div>
                <ArtifactTile
                  artifact={artifact}
                  onClick={() => setOpenArtifact(artifact)}
                  onReview={handleReview}
                />
              </div>
            }
          />
        ))}
        {generatingArtifacts.map((artifact) => (
          <GenerationStatusTile key={artifact.id} artifact={artifact} />
        ))}
        {filteredHints?.map((hint) => (
          <HintTile
            key={`hint-${hint.type}-${hint.title}`}
            hint={hint}
            isGenerating={generatingHints?.has(hint.title) ?? false}
            disabled={generatingHints?.has(hint.title) ?? false}
            onClick={() => onGenerateHint?.(hint)}
          />
        ))}
      </div>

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
