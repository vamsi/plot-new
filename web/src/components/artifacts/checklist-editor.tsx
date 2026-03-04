// =============================================================================
// CHECKLIST EDITOR
// Interactive checklist with editable text inputs, checkboxes, category grouping.
// Saves as { items: [...] } to preserve structured format.
// =============================================================================

import { useState, useCallback, useRef } from 'react'
import { PlusIcon, Trash2 } from 'lucide-react'

interface ChecklistItem {
  text?: string
  title?: string
  checked?: boolean
  category?: string
  description?: string
}

interface KeyedItem {
  item: ChecklistItem
  key: string
}

interface ChecklistEditorProps {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
}

export function ChecklistEditor({ content, onChange }: ChecklistEditorProps) {
  const nextId = useRef(0)

  const [keyed, setKeyed] = useState<KeyedItem[]>(() => {
    const raw = Array.isArray(content.items) ? (content.items as ChecklistItem[]) : []
    return raw.map((item) => ({ item: { ...item }, key: String(nextId.current++) }))
  })

  const emit = useCallback(
    (updated: KeyedItem[]) => {
      onChange({ items: updated.map((k) => k.item) })
    },
    [onChange],
  )

  const updateItem = (key: string, patch: Partial<ChecklistItem>) => {
    const next = keyed.map((k) => (k.key === key ? { ...k, item: { ...k.item, ...patch } } : k))
    setKeyed(next)
    emit(next)
  }

  const toggleChecked = (key: string) => {
    const found = keyed.find((k) => k.key === key)
    if (found) updateItem(key, { checked: !found.item.checked })
  }

  const removeItem = (key: string) => {
    const next = keyed.filter((k) => k.key !== key)
    setKeyed(next)
    emit(next)
  }

  const addItem = (category?: string) => {
    const next = [...keyed, { item: { text: '', checked: false, category: category || 'General' }, key: String(nextId.current++) }]
    setKeyed(next)
    emit(next)
  }

  // Group by category
  const grouped: Record<string, KeyedItem[]> = {}
  keyed.forEach((k) => {
    const cat = k.item.category || 'General'
    if (!grouped[cat]) grouped[cat] = []
    grouped[cat].push(k)
  })

  const categories = Object.keys(grouped)
  const showCategories = categories.length > 1 || (categories.length === 1 && categories[0] !== 'General')

  const updateCategory = (oldCat: string, newCat: string) => {
    // Prevent collision: if the target category already exists, don't rename
    if (newCat !== oldCat && grouped[newCat]) return
    const next = keyed.map((k) =>
      (k.item.category || 'General') === oldCat ? { ...k, item: { ...k.item, category: newCat } } : k,
    )
    setKeyed(next)
    emit(next)
  }

  // Progress
  const checked = keyed.filter((k) => k.item.checked).length
  const total = keyed.length

  return (
    <div className="space-y-3">
      {/* Progress bar */}
      {total > 0 && (
        <div className="flex items-center gap-3">
          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${total > 0 ? (checked / total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-xs text-muted-foreground flex-shrink-0">
            {checked}/{total}
          </span>
        </div>
      )}

      {/* Items grouped by category */}
      {Object.entries(grouped).map(([category, catItems]) => (
        <div key={category} className="space-y-1">
          {showCategories && (
            <input
              type="text"
              value={category}
              onChange={(e) => updateCategory(category, e.target.value)}
              className="text-xs font-semibold text-muted-foreground uppercase tracking-wider bg-transparent outline-none border-b border-transparent focus:border-border px-1 py-0.5 mb-1"
            />
          )}
          {catItems.map(({ item, key }) => (
            <div key={key} className="flex items-start gap-2 group py-0.5">
              <button
                onClick={() => toggleChecked(key)}
                className={`mt-1 w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center transition-colors ${
                  item.checked
                    ? 'bg-primary border-primary text-primary-foreground'
                    : 'border-border hover:border-primary'
                }`}
              >
                {item.checked && (
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 5L4 7L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
              <div className="flex-1 min-w-0 space-y-0.5">
                <input
                  type="text"
                  value={item.text ?? item.title ?? ''}
                  onChange={(e) => updateItem(key, { text: e.target.value })}
                  className={`w-full text-sm bg-transparent outline-none ${
                    item.checked ? 'line-through text-muted-foreground' : ''
                  }`}
                  placeholder="Item text..."
                />
                <input
                  type="text"
                  value={item.description ?? ''}
                  onChange={(e) => updateItem(key, { description: e.target.value })}
                  className="w-full text-xs text-muted-foreground bg-transparent outline-none"
                  placeholder="Description (optional)"
                />
              </div>
              <button
                onClick={() => removeItem(key)}
                className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-1 mt-0.5"
                title="Remove item"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          <button
            onClick={() => addItem(category)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-1 py-0.5 rounded hover:bg-muted transition-colors"
          >
            <PlusIcon size={12} />
            Add item
          </button>
        </div>
      ))}

      {/* Add item when empty */}
      {keyed.length === 0 && (
        <button
          onClick={() => addItem()}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1.5 rounded-md hover:bg-muted transition-colors"
        >
          <PlusIcon size={12} />
          Add item
        </button>
      )}
    </div>
  )
}
