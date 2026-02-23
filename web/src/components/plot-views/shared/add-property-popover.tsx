// =============================================================================
// ADD PROPERTY POPOVER
// The Notion-like "+" button for creating new custom properties.
// =============================================================================

import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { PropertyDefinition } from '@/types'
import { PROPERTY_TYPE_CONFIG } from './constants'
import { SelectOptionEditor } from './select-option-editor'
import { toSlug } from './utils'

// =============================================================================
// PROPS
// =============================================================================

interface AddPropertyPopoverProps {
  plotId: string
  existingProperties: PropertyDefinition[]
  onPropertyCreated?: (prop: PropertyDefinition) => void
  trigger?: React.ReactNode
  align?: 'start' | 'end'
}

// =============================================================================
// COMPONENT
// =============================================================================

export function AddPropertyPopover({
  plotId,
  existingProperties,
  onPropertyCreated,
  trigger,
  align = 'start',
}: AddPropertyPopoverProps) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'type' | 'configure'>('type')
  const [createdProp, setCreatedProp] = useState<PropertyDefinition | null>(null)
  const [name, setName] = useState('')
  const { createProperty, updateProperty } = usePlotConfigStore()
  const currentPlot = useActivePlotStore(s => s.currentPlot)

  const handleReset = () => {
    setStep('type')
    setCreatedProp(null)
    setName('')
  }

  const handleSelectType = async (type: string) => {
    const defaultName = `${PROPERTY_TYPE_CONFIG[type].label} ${existingProperties.filter(p => !p.is_system).length + 1}`
    setName(defaultName)
    const slug = toSlug(defaultName)

    const prop = await createProperty(plotId, {
      name: defaultName,
      slug,
      property_type: type,
    })

    if (prop) {
      setCreatedProp(prop)
      setStep('configure')
      onPropertyCreated?.(prop)
    }
  }

  const handleDone = async () => {
    if (createdProp && name.trim() && name.trim() !== createdProp.name) {
      await updateProperty(createdProp.id, { name: name.trim() })
    }
    setOpen(false)
    handleReset()
  }

  // Get the latest version of the property from the current plan
  const latestProp = createdProp
    ? currentPlot?.property_definitions?.find(p => p.id === createdProp.id) || createdProp
    : null

  return (
    <Popover open={open} onOpenChange={v => { setOpen(v); if (!v) handleReset() }}>
      <PopoverTrigger asChild>
        {trigger || (
          <button className="flex items-center justify-center w-7 h-7 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
            <Plus size={14} />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} side="bottom" className="w-72 p-0 max-h-[80vh] overflow-y-auto" sideOffset={8} collisionPadding={16}>
        {step === 'type' ? (
          <TypeSelectionStep onSelect={handleSelectType} />
        ) : (
          <ConfigureStep
            property={latestProp!}
            name={name}
            onNameChange={setName}
            onDone={handleDone}
          />
        )}
      </PopoverContent>
    </Popover>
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

// =============================================================================
// CONFIGURE STEP
// =============================================================================

function ConfigureStep({
  property,
  name,
  onNameChange,
  onDone,
}: {
  property: PropertyDefinition
  name: string
  onNameChange: (name: string) => void
  onDone: () => void
}) {
  const typeConfig = PROPERTY_TYPE_CONFIG[property.property_type]
  const isSelect = property.property_type === 'select' || property.property_type === 'multi_select'

  return (
    <div className="p-3 space-y-3">
      {/* Type badge */}
      <div className="flex items-center gap-2">
        {typeConfig && <typeConfig.icon size={14} className="text-muted-foreground" />}
        <span className="text-xs text-muted-foreground">{typeConfig?.label} property</span>
      </div>

      {/* Name input */}
      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground">Name</label>
        <Input
          value={name}
          onChange={e => onNameChange(e.target.value)}
          placeholder="Property name"
          className="h-8 text-sm"
          autoFocus
          onKeyDown={e => { if (e.key === 'Enter') onDone() }}
        />
      </div>

      {/* Select options editor */}
      {isSelect && (
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Options</label>
          <SelectOptionEditor
            propertyId={property.id}
            options={property.options || []}
          />
        </div>
      )}

      {/* Done button */}
      <div className="flex justify-end pt-1">
        <Button size="sm" onClick={onDone}>Done</Button>
      </div>
    </div>
  )
}
