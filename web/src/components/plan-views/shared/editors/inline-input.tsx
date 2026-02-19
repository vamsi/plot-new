// =============================================================================
// INLINE INPUT
// Shared click-to-edit component for text, number, and URL editors.
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'
import type { EditorVariant } from '../types'

interface InlineInputProps {
  value: string
  onSave: (val: string) => void
  type?: 'text' | 'number' | 'url'
  placeholder?: string
  variant: EditorVariant
  formatDisplay?: (val: string) => React.ReactNode
  className?: string
}

export function InlineInput({
  value,
  onSave,
  type = 'text',
  placeholder,
  variant,
  formatDisplay,
  className,
}: InlineInputProps) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setText(value)
  }, [value])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const handleSave = () => {
    setEditing(false)
    const trimmed = text.trim()
    if (trimmed !== value) {
      onSave(trimmed)
    }
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type={type}
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={handleSave}
        onKeyDown={e => {
          if (e.key === 'Enter') inputRef.current?.blur()
          if (e.key === 'Escape') { setText(value); setEditing(false) }
        }}
        onClick={e => e.stopPropagation()}
        placeholder={placeholder}
        className={cn(
          'bg-transparent outline-none border-b border-primary w-full',
          variant === 'full' ? 'text-sm' : 'text-xs',
          className,
        )}
      />
    )
  }

  const display = formatDisplay ? formatDisplay(value) : value

  return (
    <button
      onClick={() => setEditing(true)}
      className={cn(
        'truncate text-left w-full transition-colors',
        variant === 'full' ? 'text-sm hover:bg-muted/50 rounded px-1 -mx-1' : 'text-xs',
        value ? 'text-foreground' : 'text-muted-foreground/50',
        className,
      )}
    >
      {display || (variant === 'full' ? 'Empty' : '—')}
    </button>
  )
}
