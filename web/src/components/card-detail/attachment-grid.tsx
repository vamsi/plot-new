// =============================================================================
// ATTACHMENT GRID
// Inline grid of attachment tiles with type-appropriate mini previews
// =============================================================================

import { useState } from 'react'
import { ATTACHMENT_ICONS } from '@/constants'
import type { AttachmentIconType } from '@/constants'
import { extractText, AttachmentEditorModal } from './attachment-editor-modal'
import type { Attachment } from '@/types'

// =============================================================================
// MINI PREVIEWS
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
  const items = (content.items as { text?: string; title?: string; checked?: boolean }[]).slice(0, 3)
  return (
    <div className="space-y-1">
      {items.map((item, i) => (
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
    </div>
  )
}

function TablePreview({ content }: { content: Record<string, unknown> | undefined }) {
  if (!content || !Array.isArray(content.headers) || !Array.isArray(content.rows)) return <TextPreview content={content} />
  const headers = (content.headers as string[]).slice(0, 3)
  const rows = (content.rows as string[][]).slice(0, 2)
  return (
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
  )
}

// =============================================================================
// ATTACHMENT TILE
// =============================================================================

function AttachmentTile({ attachment, onClick }: { attachment: Attachment; onClick: () => void }) {
  const iconKey = (attachment.attachment_type.charAt(0).toUpperCase() + attachment.attachment_type.slice(1)) as AttachmentIconType
  const Icon = ATTACHMENT_ICONS[iconKey] || ATTACHMENT_ICONS.Document
  const previewContent = attachment.preview_content ?? attachment.content
  const previewText = extractText(previewContent)

  // Use structured preview for checklist/spreadsheet if available, otherwise show text snippet
  let Preview: React.ReactNode = null
  switch (attachment.attachment_type) {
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
  }

  // Fallback: show text snippet if we have content
  if (!Preview && previewText) {
    Preview = (
      <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
        {previewText}
      </p>
    )
  }

  return (
    <button
      onClick={onClick}
      className="text-left w-full rounded-lg border border-border hover:border-primary/30 hover:bg-muted/30 transition-colors p-3 flex flex-col gap-2 h-[140px]"
    >
      {/* Top: icon + type */}
      <div className="flex items-center gap-1.5">
        <Icon size={13} style={{ color: attachment.type_color || '#6B7280' }} className="flex-shrink-0" />
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider truncate">
          {attachment.type_label || attachment.attachment_type}
        </span>
      </div>

      {/* Title — right below the type label, wraps up to 2 lines */}
      <div className="text-xs font-medium text-foreground line-clamp-2">
        {attachment.title}
      </div>

      {/* Preview — fills remaining space */}
      {Preview && (
        <div className="flex-1 overflow-hidden">
          {Preview}
        </div>
      )}
    </button>
  )
}

// =============================================================================
// COMPONENT
// =============================================================================

interface AttachmentGridProps {
  attachments: Attachment[]
  cardId: string
}

export function AttachmentGrid({ attachments }: AttachmentGridProps) {
  const [openAttachment, setOpenAttachment] = useState<Attachment | null>(null)

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {attachments.map((attachment) => (
          <AttachmentTile
            key={attachment.id}
            attachment={attachment}
            onClick={() => setOpenAttachment(attachment)}
          />
        ))}
      </div>

      {openAttachment && (
        <AttachmentEditorModal
          attachment={openAttachment}
          open={!!openAttachment}
          onClose={() => setOpenAttachment(null)}
        />
      )}
    </>
  )
}
