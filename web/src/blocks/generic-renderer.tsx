// =============================================================================
// GENERIC RENDERER
// Renders JSON-declarative blocks from their `render` config.
// Maps each field to a built-in UI widget based on the `as` value.
// =============================================================================

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'
import type { RenderFieldConfig } from '@/lib/block-registry'

interface GenericRendererProps {
  content: Record<string, unknown>
  renderConfig: RenderFieldConfig[]
}

export function GenericRenderer({ content, renderConfig }: GenericRendererProps) {
  if (!renderConfig?.length) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

  return (
    <div className="space-y-4">
      {renderConfig.map((config, i) => (
        <FieldRenderer key={i} config={config} content={content} />
      ))}
    </div>
  )
}

function FieldRenderer({ config, content }: { config: RenderFieldConfig; content: Record<string, unknown> }) {
  const value = content[config.field]
  if (value === undefined || value === null) return null

  switch (config.as) {
    case 'heading':
      return <h2 className="text-lg font-semibold text-foreground">{String(value)}</h2>

    case 'text':
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <p className="text-sm text-foreground">{String(value)}</p>
        </div>
      )

    case 'markdown':
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <div className="text-sm leading-relaxed">
            <MarkdownMessage content={String(value)} />
          </div>
        </div>
      )

    case 'tags':
      if (!Array.isArray(value)) return null
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <div className="flex flex-wrap gap-1.5">
            {(value as string[]).map((tag, i) => (
              <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                {tag}
              </span>
            ))}
          </div>
        </div>
      )

    case 'numbered-list':
      if (!Array.isArray(value)) return null
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <ol className="list-decimal list-inside space-y-1 text-sm text-foreground">
            {(value as string[]).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ol>
        </div>
      )

    case 'checklist':
      if (!Array.isArray(value)) return null
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <div className="space-y-1.5">
            {(value as string[]).map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border border-muted-foreground/30 flex-shrink-0" />
                <span className="text-sm text-foreground">{typeof item === 'string' ? item : String(item)}</span>
              </div>
            ))}
          </div>
        </div>
      )

    case 'cards':
      if (!Array.isArray(value)) return null
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <div className="grid gap-3">
            {(value as Record<string, unknown>[]).map((card, i) => {
              const title = config.title ? String(card[config.title] || '') : ''
              const body = config.body ? String(card[config.body] || '') : ''
              return (
                <div key={i} className="rounded-lg border border-border p-3 space-y-1">
                  {title && <h4 className="text-sm font-semibold text-foreground">{title}</h4>}
                  {body && <p className="text-sm text-muted-foreground">{body}</p>}
                  {/* Render any nested lists (like decisions) */}
                  {Object.entries(card).map(([key, val]) => {
                    if (key === config.title || key === config.body) return null
                    if (Array.isArray(val)) {
                      return (
                        <div key={key} className="mt-2">
                          <p className="text-xs font-medium text-muted-foreground mb-1">{key}</p>
                          <ul className="list-disc list-inside text-sm text-foreground space-y-0.5">
                            {(val as string[]).map((item, j) => <li key={j}>{String(item)}</li>)}
                          </ul>
                        </div>
                      )
                    }
                    return null
                  })}
                </div>
              )
            })}
          </div>
        </div>
      )

    case 'table': {
      if (!Array.isArray(value) || !value.length) return null
      const headers = Object.keys(value[0] as Record<string, unknown>)
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b border-border">
                  {headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(value as Record<string, unknown>[]).map((row, ri) => (
                  <tr key={ri} className={ri % 2 === 1 ? 'bg-muted/20' : ''}>
                    {headers.map((h, ci) => (
                      <td key={ci} className="px-3 py-1.5 text-sm">{String(row[h] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )
    }

    default:
      return (
        <div>
          {config.label && <p className="text-xs font-medium text-muted-foreground mb-1">{config.label}</p>}
          <p className="text-sm text-foreground">{typeof value === 'string' ? value : JSON.stringify(value)}</p>
        </div>
      )
  }
}
