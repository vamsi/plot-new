// =============================================================================
// CHECKLIST PREVIEW COMPONENT
// Renders an interactive checklist preview for checklist-type attachments
// =============================================================================

import { useState } from 'react'
import { CheckIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

interface ChecklistPreviewProps {
  data: {
    items: { text: string; checked: boolean }[]
  }
}

export function ChecklistPreview({ data }: ChecklistPreviewProps) {
  const [items, setItems] = useState(data.items)

  const toggleItem = (index: number) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, checked: !item.checked } : item))
    )
  }

  return (
    <div className="divide-y divide-border/50">
      {items.map((item, i) => (
        <div
          key={i}
          onClick={() => toggleItem(i)}
          className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/30"
        >
          <div
            className={cn(
              'w-4 h-4 rounded border flex items-center justify-center',
              item.checked ? 'bg-success border-success' : 'border-border'
            )}
          >
            {item.checked && <CheckIcon size={10} className="text-white" />}
          </div>
          <span className={cn('text-sm', item.checked && 'text-muted-foreground line-through')}>
            {item.text}
          </span>
        </div>
      ))}
    </div>
  )
}
