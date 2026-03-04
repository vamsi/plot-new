// =============================================================================
// ADD PROPERTY POPOVER
// The Notion-like "+" button for creating new custom properties.
// Shows a type picker, then a dialog to set the name before creating.
// =============================================================================

import { useState } from 'react'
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
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { PropertyDefinition } from '@/types'
import { PROPERTY_TYPE_CONFIG } from './constants'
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
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { createProperty } = usePlotConfigStore()

  const handleSelectType = (type: string) => {
    setSelectedType(type)
    setName('')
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
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSave() } }}
                placeholder="e.g. Priority Score, Region, Owner..."
              />
            </div>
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

