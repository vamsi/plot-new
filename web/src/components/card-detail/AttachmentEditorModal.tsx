// =============================================================================
// ATTACHMENT EDITOR MODAL
// Full-screen modal with Write/Preview tabs for editing attachment content
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { CopyIcon } from '@/components/icons'
import { MarkdownMessage } from './MarkdownMessage'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { useWorkspace } from '@/providers/workspace-provider'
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
    return (content.items as Record<string, unknown>[])
      .map(i => `- ${(i.text ?? i.title) as string}`)
      .join('\n')
  }

  if (Array.isArray(content.headers) && Array.isArray(content.rows)) {
    const headers = (content.headers as string[]).join(' | ')
    const rows = (content.rows as string[][]).map(r => r.join(' | ')).join('\n')
    return `${headers}\n${rows}`
  }

  if (typeof content.subject === 'string') {
    return [content.subject, content.to ? `To: ${content.to}` : '', '', content.body].filter(Boolean).join('\n')
  }

  return JSON.stringify(content, null, 2)
}

// =============================================================================
// COMPONENT
// =============================================================================

export function AttachmentEditorModal({ attachment, open, onClose }: { attachment: Attachment; open: boolean; onClose: () => void }) {
  const { workspaceSlug } = useWorkspace()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Fetch full attachment content when modal opens
  useEffect(() => {
    if (!open || !attachment.id) return
    setLoading(true)
    setEditing(false)
    api.getAttachment(workspaceSlug, attachment.id)
      .then((full) => setContent(extractText(full.content)))
      .catch(() => toast.error('Failed to load attachment'))
      .finally(() => setLoading(false))
  }, [attachment.id, open, workspaceSlug])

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
    setContent(value)
    // Auto-resize
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
    // Debounced save
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      api.updateAttachment(workspaceSlug, attachment.id, {
        content: { body: value },
      }).catch(() => toast.error('Failed to save attachment'))
    }, 800)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* noop */ }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col gap-0 p-0">
        {/* Title bar */}
        <div className="px-5 pt-5 pb-3 pr-10">
          <DialogTitle className="text-base font-semibold">{attachment.title}</DialogTitle>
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
              value={content}
              onChange={(e) => handleContentChange(e.target.value)}
              placeholder="Write your content here using Markdown..."
              className="w-full h-full text-sm text-foreground bg-transparent resize-none outline-hidden leading-relaxed font-mono min-h-[280px]"
            />
          ) : (
            <div className="text-sm leading-relaxed min-h-[280px]">
              {content ? <MarkdownMessage content={content} /> : <span className="text-muted-foreground italic">Nothing to preview</span>}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
