// =============================================================================
// EXTENDED PROPERTIES
// Collapsible section for labels, estimate, role, and custom properties.
// "Show N more properties" toggle. Uses existing PropertyRow layout.
// =============================================================================

import { useState } from 'react'
import { PlusIcon, ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { CustomPropertyEditor, AddPropertyPopover } from '@/components/plot-views/shared'
import type { TaskDetail, PropertyDefinition, PlotCollaborator, Task } from '@/types'

// =============================================================================
// PROPERTY ROW (reused from old task-details)
// =============================================================================

function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg hover:bg-muted/50 transition-colors">
      <span className="text-[13px] text-muted-foreground w-24 flex-shrink-0">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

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

  // Count how many extended properties exist
  const extendedCount =
    (hasLabels ? 1 : 0) +
    (task.estimatedTime ? 1 : 0) +
    (task.role ? 1 : 0) +
    customProps.length

  // Nothing to show
  if (extendedCount === 0 && !plotId) return null

  // Just the "Add property" button when no properties exist
  if (extendedCount === 0 && plotId) {
    return (
      <div className="px-1">
        <AddPropertyPopover
          plotId={plotId}
          existingProperties={propertyDefinitions}
          trigger={
            <button className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1.5 rounded-md hover:bg-muted/50">
              <PlusIcon size={12} /> Add a property
            </button>
          }
        />
      </div>
    )
  }

  return (
    <div>
      {/* Toggle button */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1.5 rounded-md hover:bg-muted/50"
      >
        <ChevronRightIcon
          size={12}
          className={cn('transition-transform', expanded && 'rotate-90')}
        />
        {expanded ? 'Hide properties' : `Show ${extendedCount} more ${extendedCount === 1 ? 'property' : 'properties'}`}
      </button>

      {/* Collapsible content */}
      {expanded && (
        <div className="mt-1 border border-border rounded-xl py-1">
          {task.estimatedTime && (
            <PropertyRow label="Estimate">
              <span className="text-sm text-foreground">{task.estimatedTime}</span>
            </PropertyRow>
          )}

          {task.role && (
            <PropertyRow label="Role">
              <span className="text-sm text-foreground">{task.role}</span>
            </PropertyRow>
          )}

          {hasLabels && (
            <PropertyRow label="Labels">
              <div className="flex items-center gap-2 flex-wrap">
                {task.labels.map(label => (
                  <div
                    key={label.id}
                    className="h-6 px-3 rounded-md text-xs font-medium text-white flex items-center cursor-pointer hover:opacity-80 transition-opacity"
                    style={{ backgroundColor: label.color }}
                  >
                    {label.name}
                  </div>
                ))}
                <button className="w-6 h-6 rounded-md border border-dashed border-border hover:border-muted-foreground flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                  <PlusIcon size={12} />
                </button>
              </div>
            </PropertyRow>
          )}

          {/* Custom Properties */}
          {customProps.map(pd => (
            <PropertyRow key={pd.id} label={pd.name}>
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
            </PropertyRow>
          ))}

          {/* Add a property */}
          {plotId && (
            <div className="px-3 py-2">
              <AddPropertyPopover
                plotId={plotId}
                existingProperties={propertyDefinitions}
                trigger={
                  <button className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <PlusIcon size={12} /> Add a property
                  </button>
                }
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
