// =============================================================================
// ATTACHMENT RENDERERS
// Type-specific renderers for structured attachment content.
// Used in the editor modal Preview tab and potentially in other views.
// =============================================================================

import { MarkdownMessage } from './markdown-message'
import { CopyIcon } from '@/components/icons'
import { useState } from 'react'

// =============================================================================
// SPREADSHEET RENDERER
// =============================================================================

function SpreadsheetRenderer({ content }: { content: Record<string, unknown> }) {
  const headers = (content.headers as string[]) || []
  const rows = (content.rows as string[][]) || []

  if (!headers.length) return <FallbackRenderer content={content} />

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50 border-b border-border">
              {headers.map((h, i) => (
                <th key={i} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, ri) => (
              <tr key={ri} className={ri % 2 === 1 ? 'bg-muted/20' : ''}>
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3 py-1.5 text-sm whitespace-nowrap">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{rows.length} rows</p>
    </div>
  )
}

// =============================================================================
// DOCUMENT RENDERER
// =============================================================================

function DocumentRenderer({ content }: { content: Record<string, unknown> }) {
  const sections = content.sections as { heading?: string; content?: string }[] | undefined

  if (!sections?.length) return <FallbackRenderer content={content} />

  return (
    <div className="space-y-4">
      {sections.map((section, i) => (
        <div key={i}>
          {section.heading && (
            <h2 className="text-base font-semibold mb-2 text-foreground">{section.heading}</h2>
          )}
          {section.content && (
            <div className="text-sm leading-relaxed">
              <MarkdownMessage content={section.content} />
            </div>
          )}
          {i < sections.length - 1 && (
            <hr className="border-border/40 mt-4" />
          )}
        </div>
      ))}
    </div>
  )
}

// =============================================================================
// CHECKLIST RENDERER
// =============================================================================

interface ChecklistItem {
  title?: string
  text?: string
  checked?: boolean
  category?: string
  description?: string
}

function ChecklistRenderer({ content }: { content: Record<string, unknown> }) {
  const items = content.items as ChecklistItem[] | undefined

  if (!items?.length) return <FallbackRenderer content={content} />

  // Group by category
  const grouped: Record<string, ChecklistItem[]> = {}
  for (const item of items) {
    const cat = item.category || 'General'
    if (!grouped[cat]) grouped[cat] = []
    grouped[cat].push(item)
  }

  const categories = Object.entries(grouped)
  const totalChecked = items.filter(i => i.checked).length

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{totalChecked}/{items.length} complete</span>
        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all"
            style={{ width: `${items.length > 0 ? (totalChecked / items.length) * 100 : 0}%` }}
          />
        </div>
      </div>

      {categories.map(([category, catItems]) => {
        const catChecked = catItems.filter(i => i.checked).length
        return (
          <div key={category}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-foreground">{category}</h3>
              <span className="text-[10px] text-muted-foreground">{catChecked}/{catItems.length}</span>
            </div>
            <div className="space-y-1.5">
              {catItems.map((item, i) => (
                <div key={i} className="flex items-start gap-2.5 pl-1">
                  <div className={`mt-0.5 w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center ${item.checked ? 'bg-primary border-primary' : 'border-muted-foreground/30'}`}>
                    {item.checked && (
                      <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-white">
                        <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className={`text-sm ${item.checked ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                      {item.title ?? item.text}
                    </span>
                    {item.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// EMAIL RENDERER
// =============================================================================

function EmailRenderer({ content }: { content: Record<string, unknown> }) {
  const subject = content.subject as string | undefined
  const to = content.to as string | undefined
  const body = content.body as string | undefined

  if (!subject && !body) return <FallbackRenderer content={content} />

  return (
    <div className="space-y-0 rounded-lg border border-border overflow-hidden">
      {/* Email header */}
      <div className="bg-muted/30 px-4 py-3 space-y-1.5 border-b border-border">
        {subject && (
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-medium text-muted-foreground w-14 flex-shrink-0">Subject</span>
            <span className="text-sm font-semibold text-foreground">{subject}</span>
          </div>
        )}
        {to && (
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-medium text-muted-foreground w-14 flex-shrink-0">To</span>
            <span className="text-sm text-foreground">{to}</span>
          </div>
        )}
      </div>

      {/* Email body */}
      {body && (
        <div className="px-4 py-4 text-sm leading-relaxed">
          <MarkdownMessage content={body} />
        </div>
      )}
    </div>
  )
}

// =============================================================================
// CODE RENDERER
// =============================================================================

function CodeRenderer({ content }: { content: Record<string, unknown> }) {
  const filename = content.filename as string | undefined
  const language = content.language as string | undefined
  const code = content.content as string | undefined
  const [copied, setCopied] = useState(false)

  if (!code) return <FallbackRenderer content={content} />

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* noop */ }
  }

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      {/* File header */}
      <div className="bg-muted/50 px-3 py-2 flex items-center justify-between border-b border-border">
        <div className="flex items-center gap-2">
          {filename && <span className="text-xs font-mono text-foreground">{filename}</span>}
          {language && (
            <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded uppercase tracking-wider">
              {language}
            </span>
          )}
        </div>
        <button
          onClick={handleCopy}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors px-1.5 py-0.5 rounded hover:bg-muted"
        >
          <CopyIcon size={11} />
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>

      {/* Code content */}
      <pre className="p-3 overflow-x-auto bg-muted/20">
        <code className="text-xs font-mono leading-relaxed whitespace-pre text-foreground">
          {code}
        </code>
      </pre>
    </div>
  )
}

// =============================================================================
// VISUAL RENDERER
// =============================================================================

function VisualRenderer({ content }: { content: Record<string, unknown> }) {
  const description = content.description as string | undefined
  const layout = content.layout as string | undefined
  const elements = content.elements as Record<string, unknown>[] | undefined

  if (!description && !elements?.length) return <FallbackRenderer content={content} />

  return (
    <div className="space-y-4">
      {description && (
        <div className="text-sm leading-relaxed">
          <MarkdownMessage content={description} />
        </div>
      )}

      {layout && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded uppercase tracking-wider">
            {layout}
          </span>
        </div>
      )}

      {elements && elements.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Elements</h3>
          <div className="grid gap-2">
            {elements.map((el, i) => {
              const elType = el.type ? String(el.type) : ''
              const elLabel = String(el.label || el.text || el.name || '')
              const elPosition = el.position ? String(el.position) : ''
              return (
                <div key={i} className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
                  <div className="flex items-center gap-2">
                    {elType && (
                      <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                        {elType}
                      </span>
                    )}
                    <span className="text-sm text-foreground">{elLabel}</span>
                  </div>
                  {elPosition && (
                    <span className="text-[10px] text-muted-foreground mt-0.5 block">{elPosition}</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// FALLBACK RENDERER
// Handles {body: string} format (post-edit) and unknown structures
// =============================================================================

function FallbackRenderer({ content }: { content: Record<string, unknown> }) {
  // If content has a body field, render as markdown
  if (typeof content.body === 'string') {
    return <MarkdownMessage content={content.body} />
  }
  // If content has a content field (string), render as markdown
  if (typeof content.content === 'string') {
    return <MarkdownMessage content={content.content} />
  }
  // Last resort: pretty-print JSON
  return (
    <pre className="text-xs font-mono text-muted-foreground whitespace-pre-wrap bg-muted/30 rounded-lg p-3">
      {JSON.stringify(content, null, 2)}
    </pre>
  )
}

// =============================================================================
// MAIN RENDERER (type switch)
// =============================================================================

interface AttachmentRendererProps {
  type: string
  content: Record<string, unknown> | null | undefined
}

export function AttachmentRenderer({ type, content }: AttachmentRendererProps) {
  if (!content) return <span className="text-muted-foreground italic text-sm">No content</span>

  // Check if content was overwritten by the editor (has {body: string} format)
  // In that case, always use fallback markdown rendering regardless of type
  if (typeof content.body === 'string' && Object.keys(content).length === 1) {
    return <FallbackRenderer content={content} />
  }

  switch (type) {
    case 'spreadsheet':
      return <SpreadsheetRenderer content={content} />
    case 'document':
      return <DocumentRenderer content={content} />
    case 'checklist':
      return <ChecklistRenderer content={content} />
    case 'email':
      return <EmailRenderer content={content} />
    case 'code':
      return <CodeRenderer content={content} />
    case 'visual':
      return <VisualRenderer content={content} />
    default:
      return <FallbackRenderer content={content} />
  }
}
