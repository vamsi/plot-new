// =============================================================================
// ATTACHMENT EDITOR MODAL
// Full-screen modal with Write/Preview tabs for editing attachment content.
// Preview tab: type-aware structured rendering (tables, checklists, emails, etc.)
// Write tab: markdown editing via textarea
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { CopyIcon } from '@/components/icons'
import { AttachmentRenderer } from './attachment-renderers'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import type { Attachment } from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

/** Strip HTML tags back to plain text so markdown can re-parse it */
function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/?(h[1-6])[^>]*>/gi, (_, tag) => {
      const level = tag[1]
      return tag.startsWith('/') ? '\n\n' : '\n\n' + '#'.repeat(Number(level)) + ' '
    })
    .replace(/<\/li>\s*/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/?(ul|ol|tbody|thead|table|tr|td|th|div|span|strong|em|code|pre|blockquote)[^>]*>/gi, '')
    .replace(/<hr\s*\/?>/gi, '---\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Convert structured attachment content to a markdown string for editing. */
export function extractText(content: Record<string, unknown> | undefined | null): string {
  if (!content) return ''

  if (typeof content.body === 'string') {
    const body = content.body
    if (body.trimStart().startsWith('<')) return stripHtml(body)
    return body
  }
  if (typeof content.content === 'string') {
    const c = content.content
    if (c.trimStart().startsWith('<')) return stripHtml(c)
    return c
  }

  if (Array.isArray(content.sections)) {
    return (content.sections as { heading?: string; content?: string }[])
      .map(s => (s.heading ? `## ${s.heading}\n\n${s.content || ''}` : s.content || ''))
      .join('\n\n')
  }

  if (Array.isArray(content.items)) {
    // Group items by category for checklist
    const items = content.items as { title?: string; text?: string; checked?: boolean; category?: string; description?: string }[]
    const grouped: Record<string, typeof items> = {}
    for (const item of items) {
      const cat = item.category || 'General'
      if (!grouped[cat]) grouped[cat] = []
      grouped[cat].push(item)
    }
    const parts: string[] = []
    for (const [category, catItems] of Object.entries(grouped)) {
      if (Object.keys(grouped).length > 1) parts.push(`### ${category}`)
      for (const i of catItems) {
        const check = i.checked ? '[x]' : '[ ]'
        const title = (i.text ?? i.title) as string
        parts.push(`- ${check} ${title}`)
        if (i.description) parts.push(`  ${i.description}`)
      }
      parts.push('')
    }
    return parts.join('\n').trim()
  }

  if (Array.isArray(content.headers) && Array.isArray(content.rows)) {
    const headers = content.headers as string[]
    const rows = content.rows as string[][]
    const headerLine = `| ${headers.join(' | ')} |`
    const separatorLine = `| ${headers.map(() => '---').join(' | ')} |`
    const dataLines = rows.map(r => `| ${r.join(' | ')} |`)
    return [headerLine, separatorLine, ...dataLines].join('\n')
  }

  if (typeof content.subject === 'string') {
    const parts = [
      `**Subject:** ${content.subject}`,
      content.to ? `**To:** ${content.to}` : '',
      '',
      '---',
      '',
      content.body || '',
    ]
    return parts.filter(p => p !== undefined).join('\n')
  }

  // Code type
  if (typeof content.filename === 'string' && typeof content.language === 'string') {
    const parts = [
      `**File:** \`${content.filename}\``,
      '',
      `\`\`\`${content.language}`,
      content.content || '',
      '```',
    ]
    return parts.join('\n')
  }

  return JSON.stringify(content, null, 2)
}

// =============================================================================
// COMPONENT
// =============================================================================

export function AttachmentEditorModal({ attachment, open, onClose }: { attachment: Attachment; open: boolean; onClose: () => void }) {
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // Raw structured content from the API (for type-aware preview)
  const [rawContent, setRawContent] = useState<Record<string, unknown> | null>(null)
  // Markdown string for the Write tab
  const [editContent, setEditContent] = useState('')
  // Whether the user has made edits (triggers markdown fallback in preview)
  const [hasEdited, setHasEdited] = useState(false)
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Fetch full attachment content when modal opens
  useEffect(() => {
    if (!open || !attachment.id) return
    setLoading(true)
    setEditing(false)
    setHasEdited(false)
    api.getAttachment(attachment.id)
      .then((full) => {
        setRawContent(full.content)
        setEditContent(extractText(full.content))
      })
      .catch(() => toast.error('Failed to load attachment'))
      .finally(() => setLoading(false))
  }, [attachment.id, open])

  useEffect(() => {
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [])

  // Auto-resize textarea and focus when entering edit mode
  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus()
      const el = textareaRef.current
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
  }, [editing])

  const handleContentChange = (value: string) => {
    setEditContent(value)
    setHasEdited(true)
    // Auto-resize
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
    // Debounced save
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const newContent = { body: value }
      api.updateAttachment(attachment.id, {
        content: newContent,
      }).catch(() => toast.error('Failed to save attachment'))
      // Update raw content so preview reflects saved state
      setRawContent(newContent)
    }, 800)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editContent)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* noop */ }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-4xl h-[85vh] flex flex-col gap-0 p-0">
        {/* Title bar with type badge */}
        <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3">
          <DialogTitle className="text-base font-semibold">{attachment.title}</DialogTitle>
          {attachment.type_label && (
            <span
              className="text-[10px] font-medium px-2 py-0.5 rounded-full uppercase tracking-wider flex-shrink-0"
              style={{
                color: attachment.type_color || '#6B7280',
                backgroundColor: `${attachment.type_color || '#6B7280'}15`,
              }}
            >
              {attachment.type_label}
            </span>
          )}
        </div>

        {/* GitHub-style tab bar */}
        <div className="px-5 flex items-center justify-between border-b border-border">
          <div className="flex gap-0">
            <button
              onClick={() => setEditing(true)}
              className={cn(
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                editing
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              Write
            </button>
            <button
              onClick={() => setEditing(false)}
              className={cn(
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                !editing
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              Preview
            </button>
          </div>
          <button
            onClick={handleCopy}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors px-2 py-1 rounded-md hover:bg-muted mb-1"
          >
            <CopyIcon size={12} />
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 min-h-[300px]">
          {loading ? (
            <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">Loading...</div>
          ) : editing ? (
            <textarea
              ref={textareaRef}
              value={editContent}
              onChange={(e) => handleContentChange(e.target.value)}
              placeholder="Write your content here using Markdown..."
              className="w-full h-full text-sm text-foreground bg-transparent resize-none outline-hidden leading-relaxed font-mono min-h-[280px]"
            />
          ) : (
            <div className="text-sm leading-relaxed min-h-[280px]">
              {rawContent ? (
                <AttachmentRenderer
                  type={attachment.attachment_type}
                  content={hasEdited ? { body: editContent } : rawContent}
                />
              ) : (
                <span className="text-muted-foreground italic">Nothing to preview</span>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
