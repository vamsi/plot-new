// =============================================================================
// READ-ONLY PROPERTY VALUE RENDERER
// Lightweight renderer for property values in shared/public views.
// No editing capabilities — display only.
// Supports two sizes: 'sm' (text-xs, for grids/lists) and 'md' (text-[13px], for detail panels).
// =============================================================================

import { Calendar } from 'lucide-react'
import { formatShortDate } from '@/components/plot-views/shared/utils'
import type { PropertyDefinition, PropertyValueData } from '@/types'

interface ReadOnlyPropertyValueProps {
  value: PropertyValueData | undefined
  definition: PropertyDefinition
  /** 'sm' = text-xs (grid/list rows), 'md' = text-[13px] (detail panels) */
  size?: 'sm' | 'md'
}

export function ReadOnlyPropertyValue({ value, definition, size = 'sm' }: ReadOnlyPropertyValueProps) {
  const textClass = size === 'md' ? 'text-[13px]' : 'text-xs'
  const emptyClass = size === 'md' ? 'text-[13px] text-muted-foreground/50' : 'text-xs text-muted-foreground/50'
  const chipText = size === 'md' ? 'text-[11px]' : 'text-[10px]'
  const dotSize = size === 'md' ? 'w-2.5 h-2.5' : 'w-2 h-2'
  const chipDotSize = size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5'

  if (!value) {
    return <span className={emptyClass}>—</span>
  }

  switch (definition.property_type) {
    case 'select':
      if (value.option) {
        return (
          <span className={`inline-flex items-center gap-1.5 ${textClass}`}>
            {value.option.color && (
              <span
                className={`${dotSize} rounded-full flex-shrink-0`}
                style={{ backgroundColor: value.option.color }}
              />
            )}
            <span className="text-foreground">{value.option.label}</span>
          </span>
        )
      }
      return <span className={emptyClass}>—</span>

    case 'multi_select':
      if (value.options?.length) {
        return (
          <span className="inline-flex items-center gap-1 flex-wrap">
            {value.options.map(opt => (
              <span
                key={opt.id}
                className={`inline-flex items-center gap-1 ${chipText} px-1.5 py-0.5 rounded bg-muted text-foreground`}
              >
                {opt.color && (
                  <span className={`${chipDotSize} rounded-full flex-shrink-0`} style={{ backgroundColor: opt.color }} />
                )}
                {opt.label}
              </span>
            ))}
          </span>
        )
      }
      return <span className={emptyClass}>—</span>

    case 'text':
      return (
        <span className={`${textClass} text-foreground truncate block`}>
          {String(value.text ?? value.value ?? '')}
        </span>
      )

    case 'url':
      return (
        <span className={`${textClass} text-foreground truncate block`}>
          {String(value.text ?? value.value ?? '')}
        </span>
      )

    case 'number':
      return (
        <span className={`${textClass} text-foreground tabular-nums`}>
          {value.number ?? value.value ?? '—'}
        </span>
      )

    case 'date':
      if (value.date ?? value.value) {
        if (size === 'md') {
          return (
            <div className="flex items-center gap-2 text-[13px] text-foreground">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground/50" />
              <span>{formatShortDate(String(value.date ?? value.value))}</span>
            </div>
          )
        }
        return (
          <span className={`${textClass} text-foreground`}>
            {formatShortDate(String(value.date ?? value.value))}
          </span>
        )
      }
      return <span className={emptyClass}>—</span>

    case 'checkbox':
      return (
        <span className={`${textClass} text-foreground`}>
          {(value.bool ?? value.value) ? 'Yes' : 'No'}
        </span>
      )

    case 'person':
      return <span className={emptyClass}>—</span>

    default:
      return (
        <span className={`${textClass} text-foreground`}>
          {String(value.value ?? '—')}
        </span>
      )
  }
}
