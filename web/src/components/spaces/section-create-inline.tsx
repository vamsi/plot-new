import { useState, useRef, useEffect, useCallback } from 'react'
import { Plus } from 'lucide-react'
import { useSpaceStore } from '@/stores/space-store'
import { toast } from 'sonner'

interface SectionCreateInlineProps {
  spaceId: string
}

export function SectionCreateInline({ spaceId }: SectionCreateInlineProps) {
  const createSection = useSpaceStore((s) => s.createSection)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (creating) inputRef.current?.focus()
  }, [creating])

  const handleCreate = useCallback(async () => {
    const trimmed = name.trim()
    if (!trimmed || submitting) {
      setCreating(false)
      setName('')
      return
    }
    setSubmitting(true)
    try {
      const result = await createSection(spaceId, trimmed)
      if (result) {
        toast.success('Section created')
      } else {
        toast.error('Failed to create section')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create section')
    } finally {
      setName('')
      setCreating(false)
      setSubmitting(false)
    }
  }, [name, submitting, createSection, spaceId])

  if (!creating) {
    return (
      <button
        onClick={() => setCreating(true)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Section
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2 px-3">
      <input
        ref={inputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          // Small delay so Enter keydown can fire first
          setTimeout(() => {
            if (!submitting) handleCreate()
          }, 100)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            handleCreate()
          }
          if (e.key === 'Escape') {
            setName('')
            setCreating(false)
          }
        }}
        placeholder="Section name..."
        className="text-sm bg-transparent border-b border-primary outline-none text-foreground py-1 w-64"
        disabled={submitting}
      />
      {submitting && (
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
      )}
    </div>
  )
}
