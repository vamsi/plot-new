// =============================================================================
// ARTIFACTS TRAY COMPONENT
// Sidebar listing artifacts — clicking one opens a modal with a TipTap editor
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { SparkIcon, CopyIcon } from '@/components/icons'
import { MarkdownMessage } from './MarkdownMessage'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'
import { ARTIFACT_ICONS } from '@/constants'
import type { ArtifactIconType } from '@/constants'
import type { Artifact } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface ArtifactsTrayProps {
  artifacts: Artifact[]
  activeArtifactId: string | null
  onArtifactSelect: (id: string) => void
  cardId: string
  slate?: string
  onSlateChange?: (slate: string) => void
}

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

function extractText(content: Record<string, unknown> | undefined | null): string {
  if (!content) return ''

  if (typeof content.body === 'string') {
    const body = content.body
    // If body is HTML, strip it back to plain text for markdown rendering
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
// EDITOR MODAL
// =============================================================================

function ArtifactEditorModal({ artifact, open, onClose }: { artifact: Artifact; open: boolean; onClose: () => void }) {
  const { workspaceSlug } = useWorkspace()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Fetch full artifact content when modal opens
  useEffect(() => {
    if (!open || !artifact.id) return
    setLoading(true)
    setEditing(false)
    api.getArtifact(workspaceSlug, artifact.id)
      .then((full) => setContent(extractText(full.content)))
      .catch(err => console.error('Failed to load artifact:', err))
      .finally(() => setLoading(false))
  }, [artifact.id, open, workspaceSlug])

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
      api.updateArtifact(workspaceSlug, artifact.id, {
        content: { body: value },
      }).catch(err => console.error('Failed to save artifact:', err))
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
          <DialogTitle className="text-base font-semibold">{artifact.title}</DialogTitle>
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
              className="w-full h-full text-sm text-foreground bg-transparent resize-none outline-none leading-relaxed font-mono min-h-[280px]"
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

// =============================================================================
// SLATE EDITOR
// =============================================================================

function SlateEditor({ cardId, initialContent, onSlateChange }: { cardId: string; initialContent?: string; onSlateChange?: (slate: string) => void }) {
  const { workspaceSlug } = useWorkspace()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const editor = useEditor({
    extensions: [StarterKit],
    content: initialContent || '',
    editorProps: {
      attributes: {
        class: 'prose prose-sm dark:prose-invert max-w-none outline-none min-h-[80px] text-sm',
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        const html = ed.getHTML()
        api.updateCard(workspaceSlug, cardId, { slate: html })
          .catch(err => console.error('Failed to save slate:', err))
        onSlateChange?.(html)
      }, 800)
    },
  }, [cardId])

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.commands.setContent(initialContent || '')
    }
  }, [cardId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  if (!editor) return null

  return <EditorContent editor={editor} />
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ArtifactsTray({ artifacts, activeArtifactId, onArtifactSelect, cardId, slate, onSlateChange }: ArtifactsTrayProps) {
  const [openArtifact, setOpenArtifact] = useState<Artifact | null>(null)

  const handleArtifactClick = (artifact: Artifact) => {
    onArtifactSelect(artifact.id)
    setOpenArtifact(artifact)
  }

  return (
    <>
      <aside className="w-96 border-l border-border flex flex-col bg-card/30 overflow-hidden">
        {/* Header */}
        <div className="h-11 px-4 flex items-center border-b border-border">
          <span className="text-sm font-medium text-foreground">Artifacts</span>
        </div>

        {/* Artifact List */}
        <div className="flex-1 overflow-y-auto">
          <div className="p-3 space-y-2">
            {artifacts.map((artifact) => {
              const iconKey = (artifact.artifact_type.charAt(0).toUpperCase() + artifact.artifact_type.slice(1)) as ArtifactIconType
              const Icon = ARTIFACT_ICONS[iconKey] || ARTIFACT_ICONS.Document
              return (
                <button
                  key={artifact.id}
                  onClick={() => handleArtifactClick(artifact)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left text-sm transition-colors',
                    activeArtifactId === artifact.id
                      ? 'border-primary/50 bg-primary/5'
                      : 'border-border hover:border-primary/30 hover:bg-muted/30'
                  )}
                >
                  <Icon size={14} style={{ color: artifact.type_color || '#6B7280' }} className="flex-shrink-0" />
                  <span className="font-medium truncate">{artifact.title}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Slate - Quick Notes */}
        <div className="border-t border-border">
          <div className="px-4 py-2 flex items-center">
            <span className="text-xs font-medium text-muted-foreground">Slate</span>
          </div>
          <div className="px-3 pb-3">
            <div className="rounded-lg border border-border bg-background/50 px-3 py-2 max-h-[200px] overflow-y-auto">
              <SlateEditor cardId={cardId} initialContent={slate} onSlateChange={onSlateChange} />
            </div>
          </div>
        </div>

        {/* Generate Button */}
        <div className="p-3 border-t border-border">
          <button className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 hover:bg-primary/10 text-sm font-medium text-primary transition-colors">
            <SparkIcon size={14} />
            Generate artifact
          </button>
        </div>
      </aside>

      {/* Editor Modal */}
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
