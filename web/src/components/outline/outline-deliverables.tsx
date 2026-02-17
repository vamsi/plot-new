// =============================================================================
// OUTLINE DELIVERABLES
// Beautiful grid of AI-generated attachment previews
// =============================================================================

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'
import type { SharedAttachment } from '@/types'

// =============================================================================
// TYPE ICONS (simple emoji-style indicators)
// =============================================================================

const TYPE_ICONS: Record<string, string> = {
  spreadsheet: 'T',
  document: 'D',
  checklist: 'C',
  email: 'E',
  visual: 'V',
  code: '<>',
  custom: '*',
}

// =============================================================================
// ATTACHMENT PREVIEW RENDERERS
// =============================================================================

function SpreadsheetPreview({ content }: { content: Record<string, unknown> }) {
  const headers = (content.headers as string[]) || []
  const rows = (content.rows as string[][]) || []

  if (headers.length === 0 && rows.length === 0) return null

  return (
    <div className="mt-3 overflow-hidden rounded border border-border text-xs">
      {headers.length > 0 && (
        <div className="flex bg-muted/50 border-b border-border">
          {headers.slice(0, 4).map((h, i) => (
            <div key={i} className="px-2 py-1 font-medium text-muted-foreground truncate flex-1">
              {String(h)}
            </div>
          ))}
        </div>
      )}
      {rows.slice(0, 2).map((row, ri) => (
        <div key={ri} className="flex border-b border-border last:border-0">
          {(Array.isArray(row) ? row : []).slice(0, 4).map((cell, ci) => (
            <div key={ci} className="px-2 py-1 text-muted-foreground truncate flex-1">
              {String(cell)}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function ChecklistPreview({ content }: { content: Record<string, unknown> }) {
  const items = (content.items as Array<{ text?: string; title?: string; checked?: boolean }>) || []

  return (
    <div className="mt-3 space-y-1.5">
      {items.slice(0, 3).map((item, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <div
            className={cn(
              'w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center',
              item.checked ? 'bg-green-500 border-green-500' : 'border-border',
            )}
          >
            {item.checked && (
              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            )}
          </div>
          <span className={cn('text-muted-foreground truncate', item.checked && 'line-through')}>
            {item.title || item.text || ''}
          </span>
        </div>
      ))}
      {items.length > 3 && (
        <span className="text-xs text-muted-foreground/60">+{items.length - 3} more</span>
      )}
    </div>
  )
}

function DocumentPreview({ content }: { content: Record<string, unknown> }) {
  const sections = (content.sections as Array<{ heading?: string; content?: string }>) || []
  const firstSection = sections[0]
  if (!firstSection) return null

  const text = firstSection.content || ''
  return (
    <p className="mt-3 text-xs text-muted-foreground line-clamp-3 leading-relaxed">
      {text.slice(0, 150)}
      {text.length > 150 ? '...' : ''}
    </p>
  )
}

function CodePreview({ content }: { content: Record<string, unknown> }) {
  const code = String(content.content || '')
  const filename = String(content.filename || '')
  return (
    <div className="mt-3">
      {filename && (
        <span className="text-[10px] text-muted-foreground font-mono">{filename}</span>
      )}
      <pre className="text-xs text-muted-foreground font-mono bg-muted/50 rounded p-2 mt-1 overflow-hidden line-clamp-3">
        {code.slice(0, 200)}
      </pre>
    </div>
  )
}

function EmailPreview({ content }: { content: Record<string, unknown> }) {
  const subject = String(content.subject || '')
  const body = String(content.body || '')
  return (
    <div className="mt-3 text-xs">
      {subject && (
        <p className="font-medium text-foreground truncate">{subject}</p>
      )}
      <p className="text-muted-foreground line-clamp-2 mt-1">{body.slice(0, 120)}</p>
    </div>
  )
}

function AttachmentPreview({ attachment }: { attachment: SharedAttachment }) {
  const content = attachment.preview_content || attachment.content || {}

  switch (attachment.attachment_type) {
    case 'spreadsheet':
      return <SpreadsheetPreview content={content} />
    case 'checklist':
      return <ChecklistPreview content={content} />
    case 'document':
      return <DocumentPreview content={content} />
    case 'code':
      return <CodePreview content={content} />
    case 'email':
      return <EmailPreview content={content} />
    default:
      return null
  }
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface OutlineDeliverablesProps {
  deliverables: SharedAttachment[]
  totalCount: number
  onSwitchToViews?: () => void
  animated?: boolean
}

export function OutlineDeliverables({
  deliverables,
  totalCount,
  onSwitchToViews,
  animated = true,
}: OutlineDeliverablesProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (deliverables.length === 0) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            Deliverables
          </h2>
          {totalCount > deliverables.length && onSwitchToViews && (
            <button
              onClick={onSwitchToViews}
              className="text-xs text-primary hover:underline"
            >
              View all {totalCount} deliverables
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {deliverables.map(attachment => (
            <div
              key={attachment.id}
              className="border border-border rounded-xl p-4 bg-card hover:border-border-hover hover:shadow-xs transition-all"
            >
              {/* Type badge */}
              <div className="flex items-start gap-3 mb-1">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                  style={{ backgroundColor: attachment.type_color || '#6366F1' }}
                >
                  {TYPE_ICONS[attachment.attachment_type] || '*'}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-medium text-foreground truncate">
                    {attachment.title}
                  </h4>
                  <Badge variant="outline" className="text-[10px] mt-1">
                    {attachment.type_label || attachment.attachment_type}
                  </Badge>
                </div>
              </div>

              {/* Type-specific preview */}
              <AttachmentPreview attachment={attachment} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
