// =============================================================================
// VIEW TOOLBAR
// Notion-style database controls: Search, Filter, Display
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  SearchIcon,
  FilterIcon,
  XIcon,
} from '@/components/icons'
import { SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Phase, LayoutType, PropertyDefinition } from '@/types'
import { comparePropertyValues } from '@/components/plan-views/shared/utils'

// =============================================================================
// TYPES
// =============================================================================

export interface FilterState {
  status: string[]
  priority: string[]
  phase: string[]
  customProperties: Record<string, string[]>
}

export interface SortState {
  field: string  // 'title' | 'status' | ... | `prop:${propDefId}`
  direction: 'asc' | 'desc'
}

export interface PropertiesVisibility {
  phase: boolean
  priority: boolean
  due_date: boolean
  attachments: boolean
  assignee: boolean
  [propertyId: string]: boolean
}

export interface ViewSettings {
  showCompleted: boolean
  compactMode: boolean
  groupBy: string  // 'phase' | 'status' | 'priority' | 'none' | `prop:${propDefId}`
  properties: PropertiesVisibility
}

// Configuration for a view (filters, sort, display settings)
export interface ViewConfig {
  searchQuery: string
  filters: FilterState
  sort: SortState
  settings: ViewSettings
}

// A view = name + layout + configuration
// Everything is a view - "Board", "List", etc. are just default views
export interface View {
  id: string
  name: string
  layout: LayoutType  // How this view displays data (board, list, calendar, etc.)
  config: ViewConfig
  isDefault?: boolean  // Default views can't be deleted
}

// Legacy alias
export type SavedView = View

interface ViewToolbarProps {
  phases: Phase[]
  config: ViewConfig
  onConfigChange: (config: ViewConfig) => void
  resultCount: number
  totalCount: number
  propertyDefinitions?: PropertyDefinition[]
}

// =============================================================================
// CONSTANTS
// =============================================================================

const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

const SORT_OPTIONS = [
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'due_date', label: 'Due Date' },
  { value: 'budget', label: 'Budget' },
  { value: 'phase', label: 'Phase' },
] as const

const PROPERTY_LABELS: Record<string, string> = {
  phase: 'Phase',
  priority: 'Priority',
  due_date: 'Due date',
  attachments: 'Attachments',
  assignee: 'Assignee',
}

// =============================================================================
// SEARCH INPUT
// =============================================================================

function SearchInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isExpanded && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isExpanded])

  const handleClear = () => {
    onChange('')
    setIsExpanded(false)
  }

  if (!isExpanded && !value) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsExpanded(true)}
        className="gap-2 text-muted-foreground"
      >
        <SearchIcon size={14} />
        Search
      </Button>
    )
  }

  return (
    <div className="relative flex items-center">
      <SearchIcon size={14} className="absolute left-2.5 text-muted-foreground" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => !value && setIsExpanded(false)}
        placeholder="Search..."
        className="h-8 w-48 pl-8 pr-8 text-sm bg-secondary rounded-lg border-none outline-hidden focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground"
      />
      {value && (
        <button
          onClick={handleClear}
          className="absolute right-2 p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
        >
          <XIcon size={12} />
        </button>
      )}
    </div>
  )
}

// =============================================================================
// FILTER DROPDOWN
// =============================================================================

function FilterDropdown({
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
        <Button variant="ghost" size="icon" className="relative h-8 w-8 text-muted-foreground">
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
        {STATUS_OPTIONS.map((option) => (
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
        {PRIORITY_OPTIONS.map((option) => (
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
              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: phase.color }} />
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
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: opt.color || '#6b7280' }} />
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

// =============================================================================
// DISPLAY POPOVER
// =============================================================================

function DisplayPopover({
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
    { value: 'phase', label: 'Phase' },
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
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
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
                  {PROPERTY_LABELS[key]}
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
            value={settings.groupBy ?? 'phase'}
            onChange={(e) => onSettingsChange({ ...settings, groupBy: e.target.value })}
            className="w-full h-8 px-2 text-sm bg-secondary rounded-md border-none outline-hidden focus:ring-2 focus:ring-primary/50 text-foreground"
          >
            {groupByOptions.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {/* Show completed & Compact mode */}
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

// =============================================================================
// MAIN COMPONENT
// =============================================================================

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

// =============================================================================
// FILTER & SORT UTILITIES
// =============================================================================

import type { Task } from '@/types'

// eslint-disable-next-line react-refresh/only-export-components -- utility function for filtering
export function filterTasks(
  tasks: Task[],
  config: ViewConfig
): Task[] {
  const { searchQuery, filters, settings } = config

  return tasks.filter((task) => {
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      const matchesTitle = task.title.toLowerCase().includes(query)
      const matchesDescription = task.description?.toLowerCase().includes(query)
      if (!matchesTitle && !matchesDescription) return false
    }

    // Status filter
    if (filters.status.length > 0 && !filters.status.includes(task.status)) {
      return false
    }

    // Priority filter
    if (filters.priority.length > 0 && !filters.priority.includes(task.priority)) {
      return false
    }

    // Phase filter
    if (filters.phase.length > 0 && task.phase_id && !filters.phase.includes(task.phase_id)) {
      return false
    }

    // Custom property filters
    const customFilters = filters.customProperties || {}
    for (const [propId, selectedOptionIds] of Object.entries(customFilters)) {
      if (selectedOptionIds.length === 0) continue
      const propValue = task.properties?.[propId]
      // For select: check option.id
      const optionId = propValue?.option?.id
      if (!optionId || !selectedOptionIds.includes(optionId)) {
        return false
      }
    }

    // Show completed setting
    if (!settings.showCompleted && task.is_done) {
      return false
    }

    return true
  })
}

// eslint-disable-next-line react-refresh/only-export-components -- utility function for sorting
export function sortTasks(tasks: Task[], sort: SortState, phases: Phase[], propertyDefinitions?: PropertyDefinition[]): Task[] {
  const sorted = [...tasks].sort((a, b) => {
    let comparison = 0

    // Custom property sort
    if (sort.field.startsWith('prop:') && propertyDefinitions) {
      const propId = sort.field.slice(5)
      const propDef = propertyDefinitions.find(pd => pd.id === propId)
      if (propDef) {
        comparison = comparePropertyValues(a.properties?.[propId], b.properties?.[propId], propDef)
      }
    } else {
      switch (sort.field) {
        case 'title':
          comparison = a.title.localeCompare(b.title)
          break
        case 'status': {
          const statusOrder: Record<string, number> = { todo: 0, in_progress: 1, blocked: 2, done: 3 }
          comparison = (statusOrder[a.status] ?? 99) - (statusOrder[b.status] ?? 99)
          break
        }
        case 'priority': {
          const priorityOrder: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
          comparison = (priorityOrder[a.priority] ?? 99) - (priorityOrder[b.priority] ?? 99)
          break
        }
        case 'due_date': {
          const aDate = a.due_date ? new Date(a.due_date).getTime() : Infinity
          const bDate = b.due_date ? new Date(b.due_date).getTime() : Infinity
          comparison = aDate - bDate
          break
        }
        case 'budget':
          comparison = (a.budget || 0) - (b.budget || 0)
          break
        case 'phase': {
          const aIdx = phases.findIndex((p) => p.id === a.phase_id)
          const bIdx = phases.findIndex((p) => p.id === b.phase_id)
          comparison = aIdx - bIdx
          break
        }
      }
    }

    return sort.direction === 'asc' ? comparison : -comparison
  })

  return sorted
}

// =============================================================================
// DEFAULT VALUES
// =============================================================================

// eslint-disable-next-line react-refresh/only-export-components -- constant default properties
const DEFAULT_PROPERTIES: PropertiesVisibility = {
  phase: true,
  priority: true,
  due_date: true,
  attachments: true,
  assignee: true,
}

// eslint-disable-next-line react-refresh/only-export-components -- constant config export
export const DEFAULT_VIEW_CONFIG: ViewConfig = {
  searchQuery: '',
  filters: {
    status: [],
    priority: [],
    phase: [],
    customProperties: {},
  },
  sort: {
    field: 'phase',
    direction: 'asc',
  },
  settings: {
    showCompleted: true,
    compactMode: false,
    groupBy: 'phase',
    properties: { ...DEFAULT_PROPERTIES },
  },
}

// Creates the default views (Board, List, Calendar, Timeline, Grid)
// These are just views with default names and layouts
// eslint-disable-next-line react-refresh/only-export-components -- factory function for view setup
export function createDefaultViews(): View[] {
  return [
    { id: 'view-board', name: 'Board', layout: 'board', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-list', name: 'List', layout: 'list', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-calendar', name: 'Calendar', layout: 'calendar', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-timeline', name: 'Timeline', layout: 'timeline', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-grid', name: 'Grid', layout: 'grid', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
  ]
}
