// =============================================================================
// DISPLAY POPOVER
// Controls for property visibility, sort order, group by, and display toggles
// =============================================================================

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PropertyDefinition } from '@/types'
import {
  SORT_OPTIONS,
  PROPERTY_LABELS,
  DEFAULT_PROPERTIES,
} from './types'
import type { SortState, ViewSettings } from './types'

export function DisplayPopover({
  sort,
  settings,
  onSortChange,
  onSettingsChange,
  propertyDefinitions = [],
}: {
  sort: SortState
  settings: ViewSettings
  onSortChange: (sort: SortState) => void
  onSettingsChange: (settings: ViewSettings) => void
  propertyDefinitions?: PropertyDefinition[]
}) {
  const properties = settings.properties ?? DEFAULT_PROPERTIES
  const customDefs = propertyDefinitions.filter(pd => !pd.is_system)

  // Build system property label map: use PropertyDefinition.name if available
  const systemLabelMap: Record<string, string> = { ...PROPERTY_LABELS }
  for (const pd of propertyDefinitions) {
    if (pd.is_system && pd.system_key) {
      // Map system_key to the PROPERTY_LABELS key convention
      const key = pd.system_key === 'assigned_to' ? 'assignee' : pd.system_key
      if (key in systemLabelMap) {
        systemLabelMap[key] = pd.name
      }
    }
  }

  const toggleProperty = (key: string) => {
    onSettingsChange({
      ...settings,
      properties: { ...properties, [key]: !properties[key] },
    })
  }

  // Build dynamic sort options (built-in + custom sortable types)
  const sortableTypes = ['text', 'number', 'date', 'select']
  const dynamicSortOptions: { value: string; label: string }[] = [
    ...SORT_OPTIONS.map(o => ({ value: o.value, label: o.label })),
    ...customDefs
      .filter(pd => sortableTypes.includes(pd.property_type))
      .map(pd => ({ value: `prop:${pd.id}`, label: pd.name })),
  ]

  // Build dynamic groupBy options
  const groupableTypes = ['select']
  const groupByOptions: { value: string; label: string }[] = [
    { value: 'status', label: 'Status' },
    { value: 'priority', label: 'Priority' },
    ...customDefs
      .filter(pd => groupableTypes.includes(pd.property_type) && pd.options.length > 0)
      .map(pd => ({ value: `prop:${pd.id}`, label: pd.name })),
    { value: 'none', label: 'None' },
  ]

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Display settings">
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        {/* Properties — pill buttons */}
        <div className="px-3 pt-3 pb-2">
          <label className="text-xs font-medium text-muted-foreground">Properties</label>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {(Object.keys(PROPERTY_LABELS) as string[]).map((key) => {
              const active = properties[key] !== false
              return (
                <button
                  key={key}
                  onClick={() => toggleProperty(key)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  )}
                >
                  {systemLabelMap[key]}
                </button>
              )
            })}
            {/* Custom property pills */}
            {customDefs.map(pd => {
              const active = properties[pd.id] !== false
              return (
                <button
                  key={pd.id}
                  onClick={() => toggleProperty(pd.id)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  )}
                >
                  {pd.name}
                </button>
              )
            })}
          </div>
        </div>

        {/* Order by */}
        <div className="border-t border-border px-3 py-3 space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Order by</label>
          <div className="flex items-center gap-2">
            <select
              value={sort.field}
              onChange={(e) => onSortChange({ ...sort, field: e.target.value })}
              className="flex-1 h-8 px-2 text-sm bg-secondary rounded-md border-none outline-hidden focus:ring-2 focus:ring-primary/50 text-foreground"
            >
              {dynamicSortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              value={sort.direction}
              onChange={(e) => onSortChange({ ...sort, direction: e.target.value as SortState['direction'] })}
              className="w-20 h-8 px-2 text-sm bg-secondary rounded-md border-none outline-hidden focus:ring-2 focus:ring-primary/50 text-foreground"
            >
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
        </div>

        {/* Group by */}
        <div className="border-t border-border px-3 py-3 space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Group by</label>
          <select
            value={settings.groupBy ?? 'status'}
            onChange={(e) => onSettingsChange({ ...settings, groupBy: e.target.value })}
            className="w-full h-8 px-2 text-sm bg-secondary rounded-md border-none outline-hidden focus:ring-2 focus:ring-primary/50 text-foreground"
          >
            {groupByOptions.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {/* Show completed, Show checkbox & Compact mode */}
        <div className="border-t border-border px-3 py-3 space-y-1">
          <button
            role="switch"
            aria-checked={settings.showCompleted}
            onClick={() => onSettingsChange({ ...settings, showCompleted: !settings.showCompleted })}
            className="w-full flex items-center justify-between py-1.5 px-1 rounded hover:bg-secondary/50 transition-colors"
          >
            <span className="text-sm text-foreground">Show completed</span>
            <div className={cn('w-8 h-[18px] rounded-full transition-colors relative', settings.showCompleted ? 'bg-primary' : 'bg-muted-foreground/30')}>
              <div className={cn('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-transform', settings.showCompleted ? 'translate-x-[16px]' : 'translate-x-[2px]')} />
            </div>
          </button>
          <button
            role="switch"
            aria-checked={properties.checkbox !== false}
            onClick={() => toggleProperty('checkbox')}
            className="w-full flex items-center justify-between py-1.5 px-1 rounded hover:bg-secondary/50 transition-colors"
          >
            <span className="text-sm text-foreground">Show checkbox</span>
            <div className={cn('w-8 h-[18px] rounded-full transition-colors relative', properties.checkbox !== false ? 'bg-primary' : 'bg-muted-foreground/30')}>
              <div className={cn('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-transform', properties.checkbox !== false ? 'translate-x-[16px]' : 'translate-x-[2px]')} />
            </div>
          </button>
          <button
            role="switch"
            aria-checked={settings.compactMode}
            onClick={() => onSettingsChange({ ...settings, compactMode: !settings.compactMode })}
            className="w-full flex items-center justify-between py-1.5 px-1 rounded hover:bg-secondary/50 transition-colors"
          >
            <span className="text-sm text-foreground">Compact mode</span>
            <div className={cn('w-8 h-[18px] rounded-full transition-colors relative', settings.compactMode ? 'bg-primary' : 'bg-muted-foreground/30')}>
              <div className={cn('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-transform', settings.compactMode ? 'translate-x-[16px]' : 'translate-x-[2px]')} />
            </div>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
