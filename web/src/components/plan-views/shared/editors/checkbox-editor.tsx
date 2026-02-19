// =============================================================================
// CHECKBOX EDITOR
// =============================================================================

import { cn } from '@/lib/utils'
import type { BaseEditorProps } from '../types'

export function CheckboxEditor({ value, onValueChange, variant }: BaseEditorProps) {
  const checked = !!((value?.bool ?? value?.value))

  return (
    <button
      onClick={() => onValueChange({ value_bool: !checked })}
      className={cn(
        'rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors',
        variant === 'full' ? 'w-5 h-5' : 'w-4 h-4',
        checked ? 'bg-primary border-primary' : 'border-muted-foreground/40 hover:border-primary'
      )}
    >
      {checked && (
        <svg width={variant === 'full' ? 10 : 8} height={variant === 'full' ? 10 : 8} viewBox="0 0 12 12" fill="none" className="text-primary-foreground">
          <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
    </button>
  )
}
