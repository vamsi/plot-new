// Built-in block renderer: Document

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

export function DocumentRenderer({ content }: { content: Record<string, unknown> }) {
  const sections = content.sections as { heading?: string; content?: string }[] | undefined

  if (!sections?.length) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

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
