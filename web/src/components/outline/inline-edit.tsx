// =============================================================================
// INLINE EDIT
// Click-to-edit primitive for outline blocks. Single-line or multi-line.
// =============================================================================

import { useState, useRef, useEffect, useCallback } from 'react'
import { cn } from '@/lib/utils'

// =============================================================================
// PROPS
// =============================================================================

interface InlineEditProps {
  value: string
  onSave: (value: string) => void
  multiline?: boolean
  placeholder?: string
  displayClassName?: string
  inputClassName?: string
  allowEmpty?: boolean
  autoEdit?: boolean // Start in edit mode immediately (e.g. newly added item)
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InlineEdit({
  value,
  onSave,
  multiline = false,
  placeholder = '',
  displayClassName = '',
  inputClassName,
  allowEmpty = false,
  autoEdit = false,
}: InlineEditProps) {
  const [isEditing, setIsEditing] = useState(autoEdit)
  const [draft, setDraft] = useState(value)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)

  // Enter edit mode when autoEdit flips to true (e.g. newly added risk)
  useEffect(() => {
    if (autoEdit) setIsEditing(true)
  }, [autoEdit])

  // Sync draft when value changes externally
  useEffect(() => {
    if (!isEditing) setDraft(value)
  }, [value, isEditing])

  // Auto-focus and select on edit start
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // Auto-resize textarea
  const autoResize = useCallback(() => {
    if (multiline && inputRef.current) {
      const el = inputRef.current as HTMLTextAreaElement
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight}px`
    }
  }, [multiline])

  useEffect(() => {
    if (isEditing && multiline) autoResize()
  }, [isEditing, multiline, autoResize, draft])

  const commit = useCallback(() => {
    const trimmed = draft.trim()
    if (!allowEmpty && !trimmed) {
      // Revert — don't save empty
      setDraft(value)
    } else if (trimmed !== value.trim()) {
      onSave(trimmed)
    }
    setIsEditing(false)
  }, [draft, value, allowEmpty, onSave])

  const cancel = useCallback(() => {
    setDraft(value)
    setIsEditing(false)
  }, [value])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
    // Enter commits for single-line only
    if (e.key === 'Enter' && !multiline) {
      e.preventDefault()
      commit()
    }
  }, [cancel, commit, multiline])

  // ── Edit mode ──
  if (isEditing) {
    const cls = cn(
      'w-full bg-transparent border-none outline-hidden focus:ring-0 p-0 resize-none',
      displayClassName,
      inputClassName,
    )

    if (multiline) {
      return (
        <textarea
          ref={inputRef as React.RefObject<HTMLTextAreaElement>}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          className={cls}
          rows={1}
        />
      )
    }

    return (
      <input
        ref={inputRef as React.RefObject<HTMLInputElement>}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className={cls}
      />
    )
  }

  // ── Display mode ──
  const isEmpty = !value.trim()
  const Tag = multiline ? 'div' : 'span'

  return (
    <Tag
      onClick={() => setIsEditing(true)}
      className={cn(
        'cursor-text rounded px-1 -mx-1 transition-colors hover:bg-muted/40',
        displayClassName,
        isEmpty && 'text-muted-foreground/50 italic',
      )}
    >
      {isEmpty ? placeholder : value}
    </Tag>
  )
}
