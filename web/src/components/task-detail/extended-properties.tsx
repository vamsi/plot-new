// =============================================================================
// EXTENDED PROPERTIES
// Grid blocks for labels and custom properties — same PropertyBlock style
// as PrimaryPropertiesBar. Flows into the same grid.
// =============================================================================

import { useState } from 'react'
import { PlusIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { CustomPropertyEditor, AddPropertyPopover } from '@/components/plot-views/shared'
import { PropertyBlock } from './primary-properties-bar'
import type { TaskDetail, PropertyDefinition, PlotCollaborator, Task } from '@/types'

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface ExtendedPropertiesProps {
  task: TaskDetail
  propertyDefinitions: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  taskId?: string
  plotId?: string
  collaborators?: PlotCollaborator[]
  rawTask?: Task
}

export function ExtendedProperties({
  task,
  propertyDefinitions,
  onPropertyValueChange,
  taskId,
  plotId,
  collaborators,
  rawTask,
}: ExtendedPropertiesProps) {
  const [expanded, setExpanded] = useState(false)

  const hasLabels = task.labels.length > 0
  const customProps = propertyDefinitions.filter(pd => !pd.is_system).sort((a, b) => a.order - b.order)

  const extendedCount = (hasLabels ? 1 : 0) + customProps.length

  // Nothing to show
  if (extendedCount === 0 && !plotId) return null

  // Just the "Add property" button when no properties exist
  if (extendedCount === 0 && plotId) {
    return (
      <AddPropertyPopover
        plotId={plotId}
        existingProperties={propertyDefinitions}
        trigger={
          <button className="flex items-center gap-1.5 text-xs text-muted-foreground/40 hover:text-muted-foreground transition-colors py-1">
            <PlusIcon size={12} /> Add a property
          </button>
        }
      />
    )
  }

  return (
    <div>
      {/* Toggle */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors py-1 mb-2"
      >
        <ChevronDownIcon
          size={12}
          className={cn('transition-transform', !expanded && '-rotate-90')}
        />
        {expanded ? 'Hide' : `${extendedCount}`} {extendedCount === 1 ? 'property' : 'properties'}
      </button>

      {/* Expanded grid — same block style as native properties */}
      {expanded && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          {hasLabels && (
            <PropertyBlock label="Labels">
              <div className="flex items-center gap-1.5 flex-wrap">
                {task.labels.map(label => (
                  <div
                    key={label.id}
                    className="h-5 px-2 rounded text-[11px] font-medium text-white flex items-center"
                    style={{ backgroundColor: label.color }}
                  >
                    {label.name}
                  </div>
                ))}
                <button className="w-5 h-5 rounded border border-dashed border-border/60 hover:border-muted-foreground flex items-center justify-center text-muted-foreground/40 hover:text-muted-foreground transition-colors">
                  <PlusIcon size={10} />
                </button>
              </div>
            </PropertyBlock>
          )}

          {customProps.map(pd => (
            <PropertyBlock key={pd.id} label={pd.name}>
              <CustomPropertyEditor
                definition={pd}
                value={rawTask?.properties?.[pd.id]}
                onValueChange={data => {
                  if (taskId && onPropertyValueChange) {
                    onPropertyValueChange(taskId, pd.id, data)
                  }
                }}
                variant="full"
                collaborators={collaborators}
              />
            </PropertyBlock>
          ))}

          {plotId && (
            <AddPropertyPopover
              plotId={plotId}
              existingProperties={propertyDefinitions}
              trigger={
                <button className="rounded-lg border border-dashed border-border/50 px-3 py-2.5 min-w-0 hover:border-border hover:bg-muted/20 transition-colors text-left flex flex-col justify-center">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground/40 hover:text-muted-foreground transition-colors">
                    <PlusIcon size={12} /> Add property
                  </div>
                </button>
              }
            />
          )}
        </div>
      )}
    </div>
  )
}
