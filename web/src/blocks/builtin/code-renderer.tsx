// Built-in block renderer: Code

import { useState } from 'react'
import { CopyIcon } from '@/components/icons'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

export function CodeRenderer({ content }: { content: Record<string, unknown> }) {
  const filename = content.filename as string | undefined
  const language = content.language as string | undefined
  const code = content.content as string | undefined
  const [copied, setCopied] = useState(false)

  if (!code) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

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
