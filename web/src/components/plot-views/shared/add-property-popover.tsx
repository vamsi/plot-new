// =============================================================================
// ADD PROPERTY POPOVER
// The Notion-like "+" button for creating new custom properties.
// Shows a type picker, then a dialog to set the name before creating.
// =============================================================================

import { useState, useRef } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { PropertyDefinition } from '@/types'
import { PROPERTY_TYPE_CONFIG, OPTION_COLORS } from './constants'
import { toSlug } from './utils'

// =============================================================================
// PROPS
// =============================================================================

interface AddPropertyPopoverProps {
  plotId: string
  onPropertyCreated?: (prop: PropertyDefinition) => void
  trigger?: React.ReactNode
  align?: 'start' | 'end'
}

// =============================================================================
// COMPONENT
// =============================================================================

export function AddPropertyPopover({
  plotId,
  onPropertyCreated,
  trigger,
  align = 'start',
}: AddPropertyPopoverProps) {
  const [open, setOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedType, setSelectedType] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [pendingOptions, setPendingOptions] = useState<{ value: string; label: string; color: string; order: number }[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { createProperty } = usePlotConfigStore()

  const isSelectType = selectedType === 'select' || selectedType === 'multi_select'

  const handleSelectType = (type: string) => {
    setSelectedType(type)
    setName('')
    setPendingOptions([])
    setOpen(false)
    setDialogOpen(true)
  }

  const handleSave = async () => {
    const trimmedName = name.trim()
    if (!trimmedName || !selectedType || isSubmitting) return

    setIsSubmitting(true)
    try {
      const prop = await createProperty(plotId, {
        name: trimmedName,
        slug: toSlug(trimmedName),
        property_type: selectedType,
        ...(isSelectType && pendingOptions.length > 0 ? { options: pendingOptions } : {}),
      })
      setDialogOpen(false)
      if (prop) onPropertyCreated?.(prop)
    } catch {
      toast.error('Failed to create property')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    setDialogOpen(nextOpen)
    if (!nextOpen) {
      setSelectedType(null)
      setName('')
      setPendingOptions([])
    }
  }

  const typeLabel = selectedType ? PROPERTY_TYPE_CONFIG[selectedType]?.label : ''

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          {trigger || (
            <button className="flex items-center justify-center w-7 h-7 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
              <Plus size={14} />
            </button>
          )}
        </PopoverTrigger>
        <PopoverContent align={align} side="bottom" className="w-72 p-0" sideOffset={8} collisionPadding={16}>
          <TypeSelectionStep onSelect={handleSelectType} />
        </PopoverContent>
      </Popover>

      <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New {typeLabel} Property</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">
                Name <span className="text-destructive">*</span>
              </label>
              <Input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !isSelectType) { e.preventDefault(); handleSave() } }}
                placeholder="e.g. Priority Score, Region, Owner..."
              />
            </div>

            {isSelectType && (
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">
                  Options
                </label>
                <InlineOptionCreator options={pendingOptions} onChange={setPendingOptions} />
              </div>
            )}
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost" size="sm">Cancel</Button>
            </DialogClose>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={!name.trim() || isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />
                  Creating...
                </>
              ) : (
                'Save'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// =============================================================================
// INLINE OPTION CREATOR
// =============================================================================

function InlineOptionCreator({
  options,
  onChange,
}: {
  options: { value: string; label: string; color: string; order: number }[]
  onChange: (opts: { value: string; label: string; color: string; order: number }[]) => void
}) {
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const handleAdd = () => {
    const trimmed = input.trim()
    if (!trimmed) return
    const slug = toSlug(trimmed)
    if (options.some(o => o.value === slug)) {
      toast.error('Option already exists')
      return
    }
    onChange([...options, {
      value: slug,
      label: trimmed,
      color: OPTION_COLORS[options.length % OPTION_COLORS.length],
      order: options.length,
    }])
    setInput('')
    inputRef.current?.focus()
  }

  const handleRemove = (index: number) => {
    onChange(options.filter((_, i) => i !== index).map((o, i) => ({ ...o, order: i })))
  }

  return (
    <div className="rounded-md border border-border bg-muted/30 p-2">
      {options.length > 0 && (
        <div className="max-h-[180px] overflow-y-auto space-y-0.5 mb-2">
          {options.map((opt, i) => (
            <div key={opt.value} className="flex items-center gap-2 group h-7 px-1">
              <span
                className="w-3 h-3 rounded-full flex-shrink-0 ring-1 ring-black/10"
                style={{ backgroundColor: opt.color }}
              />
              <span className="flex-1 text-xs text-foreground truncate">{opt.label}</span>
              <button
                type="button"
                onClick={() => handleRemove(i)}
                className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity flex-shrink-0"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAdd() } }}
          placeholder="Add option..."
          className="flex-1 text-xs bg-transparent outline-none border-b border-border focus:border-primary px-1 py-1 placeholder:text-muted-foreground/50"
        />
      </div>
      <p className="text-[10px] text-muted-foreground mt-1.5">Press Enter to add each option</p>
    </div>
  )
}

// =============================================================================
// TYPE SELECTION STEP
// =============================================================================

function TypeSelectionStep({ onSelect }: { onSelect: (type: string) => void }) {
  const types = Object.entries(PROPERTY_TYPE_CONFIG)

  return (
    <div className="p-3">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
        Property type
      </p>
      <div className="grid grid-cols-2 gap-1">
        {types.map(([key, config]) => {
          const Icon = config.icon
          return (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className="flex items-center gap-2 px-2.5 py-2 rounded-md hover:bg-muted transition-colors text-left"
            >
              <Icon size={14} className="text-muted-foreground flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">{config.label}</p>
                <p className="text-[10px] text-muted-foreground truncate">{config.description}</p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

