// =============================================================================
// NUMBER EDITOR
// =============================================================================

import type { BaseEditorProps } from '../types'
import { InlineInput } from './inline-input'

export function NumberEditor({ value, onValueChange, variant }: BaseEditorProps) {
  const numVal = value?.number ?? (typeof value?.value === 'number' ? value.value : undefined)
  const displayValue = numVal !== undefined ? String(numVal) : ''

  return (
    <InlineInput
      value={displayValue}
      onSave={val => {
        if (val === '') {
          if (numVal !== undefined) onValueChange(null)
          return
        }
        const parsed = Number(val)
        if (!isNaN(parsed) && parsed !== numVal) {
          onValueChange({ value_number: parsed })
        }
      }}
      type="number"
      variant={variant}
      className="font-mono"
    />
  )
}
