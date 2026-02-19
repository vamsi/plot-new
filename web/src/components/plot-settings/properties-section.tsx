import { Plus } from 'lucide-react'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import { Separator } from '@/components/ui/separator'
import { AddPropertyPopover } from '@/components/plot-views/shared/add-property-popover'
import { PropertyRow } from './property-row'

export function PropertiesSection({ plotId }: { plotId: string }) {
  const { currentPlot } = useActivePlotStore()
  const { updateProperty, deleteProperty } = usePlotConfigStore()

  const properties = [...(currentPlot?.property_definitions || [])]
    .filter(pd => !pd.is_system)
    .sort((a, b) => a.order - b.order)

  return (
    <div className="p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold">Properties</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage custom properties for tasks in this plot.
        </p>
      </div>

      <Separator />

      {properties.length > 0 ? (
        <div className="rounded-lg border border-border overflow-hidden">
          {properties.map((prop, index) => (
            <PropertyRow
              key={prop.id}
              property={prop}
              onUpdate={updateProperty}
              onDelete={deleteProperty}
              isLast={index === properties.length - 1}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-8 text-center">
          <p className="text-sm text-muted-foreground">No custom properties yet</p>
          <p className="text-xs text-muted-foreground mt-1">Add a property to track custom data on tasks</p>
        </div>
      )}

      <AddPropertyPopover
        plotId={plotId}
        existingProperties={currentPlot?.property_definitions ?? []}
        trigger={
          <button className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors py-1">
            <Plus className="size-4" />
            Add property
          </button>
        }
      />
    </div>
  )
}
