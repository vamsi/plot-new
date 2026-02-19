// =============================================================================
// TEXT EDITOR
// =============================================================================

import type { BaseEditorProps } from '../types'
import { InlineInput } from './inline-input'

export function TextEditor({ value, onValueChange, variant }: BaseEditorProps) {
  const displayValue = String(value?.text || value?.value || '')

  return (
    <InlineInput
      value={displayValue}
      onSave={val => {
        if (val) {
          onValueChange({ value_text: val })
        } else {
          onValueChange(null)
        }
      }}
      variant={variant}
    />
  )
}
