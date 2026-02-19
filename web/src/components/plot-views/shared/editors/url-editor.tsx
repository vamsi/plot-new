// =============================================================================
// URL EDITOR
// =============================================================================

import { ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { BaseEditorProps } from '../types'
import { InlineInput } from './inline-input'

export function UrlEditor({ value, onValueChange, variant }: BaseEditorProps) {
  const urlStr = String(value?.text || value?.value || '')

  if (urlStr) {
    return (
      <div className="flex items-center gap-1 max-w-full">
        <InlineInput
          value={urlStr}
          onSave={val => {
            if (val) {
              onValueChange({ value_text: val })
            } else {
              onValueChange(null)
            }
          }}
          type="url"
          placeholder="https://..."
          variant={variant}
          formatDisplay={val => (
            <span className={cn(
              'truncate text-primary hover:underline',
              variant === 'full' ? 'text-sm' : 'text-xs',
            )}>
              {val.replace(/^https?:\/\//, '').slice(0, 30)}
            </span>
          )}
        />
        <a
          href={urlStr.startsWith('http') ? urlStr : `https://${urlStr}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={e => e.stopPropagation()}
          className="flex-shrink-0 text-muted-foreground hover:text-foreground"
        >
          <ExternalLink size={10} />
        </a>
      </div>
    )
  }

  return (
    <InlineInput
      value=""
      onSave={val => {
        if (val) onValueChange({ value_text: val })
      }}
      type="url"
      placeholder="https://..."
      variant={variant}
    />
  )
}
