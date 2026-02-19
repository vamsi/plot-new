// =============================================================================
// VIEW TOOLBAR
// Notion-style database controls: Search, Filter, Display
// =============================================================================

import type { Phase, PropertyDefinition } from '@/types'
import type { ViewConfig } from './types'
import { SearchInput } from './search-input'
import { FilterDropdown } from './filter-dropdown'
import { DisplayPopover } from './display-popover'

interface ViewToolbarProps {
  phases: Phase[]
  config: ViewConfig
  onConfigChange: (config: ViewConfig) => void
  resultCount: number
  totalCount: number
  propertyDefinitions?: PropertyDefinition[]
}

export function ViewToolbar({
  phases,
  config,
  onConfigChange,
  resultCount,
  totalCount,
  propertyDefinitions,
}: ViewToolbarProps) {
  const { searchQuery, filters, sort, settings } = config

  const updateConfig = (updates: Partial<ViewConfig>) => {
    onConfigChange({ ...config, ...updates })
  }

  const customFilterCount = Object.values(filters.customProperties || {}).reduce((sum, arr) => sum + arr.length, 0)
  const hasActiveFilters = filters.status.length > 0 || filters.priority.length > 0 || filters.phase.length > 0 || customFilterCount > 0
  const isFiltered = searchQuery || hasActiveFilters

  return (
    <div className="flex items-center gap-1">
      <SearchInput
        value={searchQuery}
        onChange={(value) => updateConfig({ searchQuery: value })}
      />
      <FilterDropdown
        phases={phases}
        filters={filters}
        onChange={(value) => updateConfig({ filters: value })}
        propertyDefinitions={propertyDefinitions}
      />
      <DisplayPopover
        sort={sort}
        settings={settings}
        onSortChange={(value) => updateConfig({ sort: value })}
        onSettingsChange={(value) => updateConfig({ settings: value })}
        propertyDefinitions={propertyDefinitions}
      />
      {isFiltered && (
        <span className="text-[11px] text-muted-foreground ml-1 tabular-nums">
          {resultCount}/{totalCount}
        </span>
      )}
    </div>
  )
}
