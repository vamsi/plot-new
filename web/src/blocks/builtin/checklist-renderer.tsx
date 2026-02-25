// Built-in block renderer: Checklist

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { extractText } from '@/lib/artifact-text'

interface ChecklistItem {
  title?: string
  text?: string
  checked?: boolean
  category?: string
  description?: string
}

export function ChecklistRenderer({ content }: { content: Record<string, unknown> }) {
  const items = content.items as ChecklistItem[] | undefined

  if (!items?.length) {
    const text = extractText(content, { jsonFence: true })
    return text ? <MarkdownMessage content={text} /> : null
  }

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
