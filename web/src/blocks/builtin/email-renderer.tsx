// Built-in block renderer: Email

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

export function EmailRenderer({ content }: { content: Record<string, unknown> }) {
  const subject = content.subject as string | undefined
  const to = content.to as string | undefined
  const body = content.body as string | undefined

  if (!subject && !body) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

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
