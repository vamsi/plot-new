// =============================================================================
// FILTER DROPDOWN
// Multi-facet filter menu for status, priority, phase, and custom properties
// =============================================================================

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu'
import { FilterIcon } from '@/components/icons'
import type { Phase, PropertyDefinition } from '@/types'
import {
  getStatusOptions,
  getPriorityOptions,
} from '@/components/plot-views/shared/constants'
import { STATUS_OPTIONS, PRIORITY_OPTIONS } from './types'
import type { FilterState } from './types'

export function FilterDropdown({
  phases,
  filters,
  onChange,
  propertyDefinitions = [],
}: {
  phases: Phase[]
  filters: FilterState
  onChange: (filters: FilterState) => void
  propertyDefinitions?: PropertyDefinition[]
}) {
  // Resolve status/priority options from property definitions (supports custom options)
  const resolvedStatusOptions = propertyDefinitions.length > 0
    ? getStatusOptions(propertyDefinitions)
    : STATUS_OPTIONS
  const resolvedPriorityOptions = propertyDefinitions.length > 0
    ? getPriorityOptions(propertyDefinitions)
    : PRIORITY_OPTIONS

  const customCounts = Object.values(filters.customProperties || {}).reduce((sum, arr) => sum + arr.length, 0)
  const activeCount = filters.status.length + filters.priority.length + filters.phase.length + customCounts

  const toggleFilter = (type: 'status' | 'priority' | 'phase', value: string) => {
    const current = filters[type]
    const updated = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value]
    onChange({ ...filters, [type]: updated })
  }

  const toggleCustomFilter = (propId: string, optionId: string) => {
    const custom = { ...(filters.customProperties || {}) }
    const current = custom[propId] || []
    custom[propId] = current.includes(optionId)
      ? current.filter(v => v !== optionId)
      : [...current, optionId]
    if (custom[propId].length === 0) delete custom[propId]
    onChange({ ...filters, customProperties: custom })
  }

  const clearAll = () => {
    onChange({ status: [], priority: [], phase: [], customProperties: {} })
  }

  // Only select/multi_select properties with options can be filtered
  const filterableDefs = propertyDefinitions.filter(
    pd => !pd.is_system && (pd.property_type === 'select' || pd.property_type === 'multi_select') && pd.options.length > 0
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-8 w-8 text-muted-foreground" aria-label="Filter tasks">
          <FilterIcon size={14} />
          {activeCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 text-[10px] font-medium bg-primary text-primary-foreground rounded-full flex items-center justify-center">
              {activeCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 max-h-[70vh] overflow-y-auto">
        <div className="flex items-center justify-between px-2 py-1.5">
          <DropdownMenuLabel className="p-0 text-xs">Filters</DropdownMenuLabel>
          {activeCount > 0 && (
            <button
              onClick={clearAll}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear all
            </button>
          )}
        </div>
        <DropdownMenuSeparator />

        {/* Status */}
        <DropdownMenuLabel className="text-xs text-muted-foreground">Status</DropdownMenuLabel>
        {resolvedStatusOptions.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            className="pl-6"
            checked={filters.status.includes(option.value)}
            onCheckedChange={() => toggleFilter('status', option.value)}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}

        <DropdownMenuSeparator />

        {/* Priority */}
        <DropdownMenuLabel className="text-xs text-muted-foreground">Priority</DropdownMenuLabel>
        {resolvedPriorityOptions.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            className="pl-6"
            checked={filters.priority.includes(option.value)}
            onCheckedChange={() => toggleFilter('priority', option.value)}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}

        <DropdownMenuSeparator />

        {/* Phase */}
        <DropdownMenuLabel className="text-xs text-muted-foreground">Phase</DropdownMenuLabel>
        {phases.map((phase) => (
          <DropdownMenuCheckboxItem
            key={phase.id}
            className="pl-6"
            checked={filters.phase.includes(phase.id)}
            onCheckedChange={() => toggleFilter('phase', phase.id)}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="color-dot" style={{ backgroundColor: phase.color }} />
              <span className="truncate">{phase.name}</span>
            </div>
          </DropdownMenuCheckboxItem>
        ))}

        {/* Custom select properties */}
        {filterableDefs.map(pd => {
          const selectedIds = filters.customProperties?.[pd.id] || []
          const sortedOptions = [...pd.options].sort((a, b) => a.order - b.order)
          return (
            <div key={pd.id}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">{pd.name}</DropdownMenuLabel>
              {sortedOptions.map(opt => (
                <DropdownMenuCheckboxItem
                  key={opt.id}
                  className="pl-6"
                  checked={selectedIds.includes(opt.id)}
                  onCheckedChange={() => toggleCustomFilter(pd.id, opt.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="color-dot" style={{ backgroundColor: opt.color || 'var(--phase-default)' }} />
                    <span className="truncate">{opt.label}</span>
                  </div>
                </DropdownMenuCheckboxItem>
              ))}
            </div>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
