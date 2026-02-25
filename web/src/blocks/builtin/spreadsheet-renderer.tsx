// Built-in block renderer: Spreadsheet

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

export function SpreadsheetRenderer({ content }: { content: Record<string, unknown> }) {
  const headers = (content.headers as string[]) || []
  const rows = (content.rows as string[][]) || []

  if (!headers.length) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50 border-b border-border">
              {headers.map((h, i) => (
                <th key={i} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, ri) => (
              <tr key={ri} className={ri % 2 === 1 ? 'bg-muted/20' : ''}>
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3 py-1.5 text-sm">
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
