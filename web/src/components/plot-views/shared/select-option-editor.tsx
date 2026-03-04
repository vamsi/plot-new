// =============================================================================
// SELECT OPTION EDITOR
// Inline management of select/multi-select options.
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { SelectOption } from '@/types'
import { OPTION_COLORS } from './constants'
import { toSlug } from './utils'

// =============================================================================
// PROPS
// =============================================================================

interface SelectOptionEditorProps {
  propertyId: string
  options: SelectOption[]
}

// =============================================================================
// COMPONENT
// =============================================================================

export function SelectOptionEditor({ propertyId, options }: SelectOptionEditorProps) {
  const sorted = [...options].sort((a, b) => a.order - b.order)
  const [newLabel, setNewLabel] = useState('')
  const [isAdding, setIsAdding] = useState(false)
  const addInputRef = useRef<HTMLInputElement>(null)
  const { createOption, updateOption, deleteOption } = usePlotConfigStore()

  const handleAdd = async () => {
    const trimmed = newLabel.trim()
    if (!trimmed) return
    setIsAdding(true)
    const slug = toSlug(trimmed)
    await createOption(propertyId, {
      value: slug,
      label: trimmed,
      color: OPTION_COLORS[options.length % OPTION_COLORS.length],
      order: options.length,
    })
    setNewLabel('')
    setIsAdding(false)
    addInputRef.current?.focus()
  }

  return (
    <div className="space-y-1 max-h-[200px] overflow-y-auto">
      {sorted.map(opt => (
        <OptionRow
          key={opt.id}
          option={opt}
          onUpdate={(data) => updateOption(opt.id, data)}
          onDelete={() => deleteOption(opt.id)}
        />
      ))}

      {/* Add option input */}
      <div className="flex items-center gap-2 mt-1">
        <input
          ref={addInputRef}
          value={newLabel}
          onChange={e => setNewLabel(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') handleAdd()
          }}
          placeholder="Add option..."
          disabled={isAdding}
          className="flex-1 text-xs bg-transparent outline-none border-b border-border focus:border-primary px-1 py-1 placeholder:text-muted-foreground/50"
        />
      </div>
    </div>
  )
}

// =============================================================================
// OPTION ROW
// =============================================================================

function OptionRow({
  option,
  onUpdate,
  onDelete,
}: {
  option: SelectOption
  onUpdate: (data: { label?: string; color?: string; value?: string }) => Promise<boolean>
  onDelete: () => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(option.label)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLabel(option.label)
  }, [option.label])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const handleSave = async () => {
    setEditing(false)
    const trimmed = label.trim()
    if (trimmed && trimmed !== option.label) {
      await onUpdate({ label: trimmed, value: toSlug(trimmed) })
    } else {
      setLabel(option.label)
    }
  }

  return (
    <div className="flex items-center gap-2 group h-7">
      {/* Color dot with picker */}
      <ColorDotPicker
        color={option.color || '#6b7280'}
        onChange={color => onUpdate({ color })}
      />

      {/* Label */}
      {editing ? (
        <input
          ref={inputRef}
          value={label}
          onChange={e => setLabel(e.target.value)}
          onBlur={handleSave}
          onKeyDown={e => {
            if (e.key === 'Enter') inputRef.current?.blur()
            if (e.key === 'Escape') { setLabel(option.label); setEditing(false) }
          }}
          className="flex-1 text-xs bg-transparent outline-none border-b border-primary px-0.5"
        />
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="flex-1 text-xs text-foreground text-left truncate hover:underline"
        >
          {option.label}
        </button>
      )}

      {/* Delete */}
      <button
        onClick={() => onDelete()}
        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity flex-shrink-0"
      >
        <X size={12} />
      </button>
    </div>
  )
}

// =============================================================================
// COLOR DOT PICKER
// =============================================================================

function ColorDotPicker({ color, onChange }: { color: string; onChange: (c: string) => void }) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="w-3 h-3 rounded-full flex-shrink-0 ring-1 ring-black/10 hover:scale-125 transition-transform"
          style={{ backgroundColor: color }}
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2" align="start" sideOffset={6}>
        <div className="grid grid-cols-6 gap-1.5">
          {OPTION_COLORS.map(c => (
            <button
              key={c}
              onClick={() => { onChange(c); setOpen(false) }}
              className={cn(
                'w-5 h-5 rounded-full transition-all hover:scale-110',
                c === color
                  ? 'ring-2 ring-foreground ring-offset-1 ring-offset-background'
                  : 'ring-1 ring-black/10'
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
