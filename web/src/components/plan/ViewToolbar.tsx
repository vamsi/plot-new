// =============================================================================
// VIEW TOOLBAR
// Notion-style database controls: Search, Filter, Sort, Settings, Save View
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu'
import {
  SearchIcon,
  FilterIcon,
  SortIcon,
  SettingsIcon,
  CheckIcon,
  XIcon,
  ChevronDownIcon,
} from '@/components/icons'
import type { Phase } from '@/data'
import type { LayoutType } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface FilterState {
  status: string[]
  priority: string[]
  phase: string[]
}

export interface SortState {
  field: 'title' | 'status' | 'priority' | 'due_date' | 'budget' | 'phase'
  direction: 'asc' | 'desc'
}

export interface ViewSettings {
  showCompleted: boolean
  compactMode: boolean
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
        placeholder="Search tasks..."
        className="h-8 w-48 pl-8 pr-8 text-sm bg-secondary rounded-lg border-none outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground"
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
}: {
  phases: Phase[]
  filters: FilterState
  onChange: (filters: FilterState) => void
}) {
  const activeCount = filters.status.length + filters.priority.length + filters.phase.length

  const toggleFilter = (type: keyof FilterState, value: string) => {
    const current = filters[type]
    const updated = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value]
    onChange({ ...filters, [type]: updated })
  }

  const clearAll = () => {
    onChange({ status: [], priority: [], phase: [] })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
          <FilterIcon size={14} />
          Filter
          {activeCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-xs bg-primary text-primary-foreground rounded-full">
              {activeCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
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
            checked={filters.phase.includes(phase.id)}
            onCheckedChange={() => toggleFilter('phase', phase.id)}
          >
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: phase.color }} />
              {phase.name}
            </div>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// SORT DROPDOWN
// =============================================================================

function SortDropdown({
  sort,
  onChange,
}: {
  sort: SortState
  onChange: (sort: SortState) => void
}) {
  const currentLabel = SORT_OPTIONS.find((o) => o.value === sort.field)?.label || 'Sort'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
          <SortIcon size={14} />
          {currentLabel}
          <ChevronDownIcon size={12} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuLabel className="text-xs">Sort by</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SORT_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onChange({ ...sort, field: option.value })}
            className="flex items-center justify-between"
          >
            {option.label}
            {sort.field === option.value && <CheckIcon size={12} className="text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs">Direction</DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => onChange({ ...sort, direction: 'asc' })}
          className="flex items-center justify-between"
        >
          Ascending
          {sort.direction === 'asc' && <CheckIcon size={12} className="text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onChange({ ...sort, direction: 'desc' })}
          className="flex items-center justify-between"
        >
          Descending
          {sort.direction === 'desc' && <CheckIcon size={12} className="text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// SETTINGS DROPDOWN
// =============================================================================

function SettingsDropdown({
  settings,
  onChange,
}: {
  settings: ViewSettings
  onChange: (settings: ViewSettings) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
          <SettingsIcon size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-xs">View Settings</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={settings.showCompleted}
          onCheckedChange={(checked) => onChange({ ...settings, showCompleted: checked })}
        >
          Show completed
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={settings.compactMode}
          onCheckedChange={(checked) => onChange({ ...settings, compactMode: checked })}
        >
          Compact mode
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
}: ViewToolbarProps) {
  const { searchQuery, filters, sort, settings } = config

  const updateConfig = (updates: Partial<ViewConfig>) => {
    onConfigChange({ ...config, ...updates })
  }

  const hasActiveFilters = filters.status.length > 0 || filters.priority.length > 0 || filters.phase.length > 0
  const isFiltered = searchQuery || hasActiveFilters

  return (
    <div className="flex items-center justify-between px-5 py-2 border-b border-border/50">
      {/* Left: Search + Filter + Sort */}
      <div className="flex items-center gap-1">
        <SearchInput
          value={searchQuery}
          onChange={(value) => updateConfig({ searchQuery: value })}
        />
        <FilterDropdown
          phases={phases}
          filters={filters}
          onChange={(value) => updateConfig({ filters: value })}
        />
        <SortDropdown
          sort={sort}
          onChange={(value) => updateConfig({ sort: value })}
        />
      </div>

      {/* Right: Result count + Settings */}
      <div className="flex items-center gap-2">
        {isFiltered && (
          <span className="text-xs text-muted-foreground">
            {resultCount} of {totalCount} tasks
          </span>
        )}
        <SettingsDropdown
          settings={settings}
          onChange={(value) => updateConfig({ settings: value })}
        />
      </div>
    </div>
  )
}

// =============================================================================
// FILTER & SORT UTILITIES
// =============================================================================

import type { Card } from '@/types'

// eslint-disable-next-line react-refresh/only-export-components -- utility function for filtering
export function filterCards(
  cards: Card[],
  config: ViewConfig
): Card[] {
  const { searchQuery, filters, settings } = config

  return cards.filter((card) => {
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      const matchesTitle = card.title.toLowerCase().includes(query)
      const matchesDescription = card.description?.toLowerCase().includes(query)
      if (!matchesTitle && !matchesDescription) return false
    }

    // Status filter
    if (filters.status.length > 0 && !filters.status.includes(card.status)) {
      return false
    }

    // Priority filter
    if (filters.priority.length > 0 && !filters.priority.includes(card.priority)) {
      return false
    }

    // Phase filter
    if (filters.phase.length > 0 && card.phase && !filters.phase.includes(card.phase)) {
      return false
    }

    // Show completed setting
    if (!settings.showCompleted && card.status === 'done') {
      return false
    }

    return true
  })
}

// eslint-disable-next-line react-refresh/only-export-components -- utility function for sorting
export function sortCards(cards: Card[], sort: SortState, phases: Phase[]): Card[] {
  const sorted = [...cards].sort((a, b) => {
    let comparison = 0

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
        const aIdx = phases.findIndex((p) => p.id === a.phase)
        const bIdx = phases.findIndex((p) => p.id === b.phase)
        comparison = aIdx - bIdx
        break
      }
    }

    return sort.direction === 'asc' ? comparison : -comparison
  })

  return sorted
}

// =============================================================================
// DEFAULT VALUES
// =============================================================================

// eslint-disable-next-line react-refresh/only-export-components -- constant config export
export const DEFAULT_VIEW_CONFIG: ViewConfig = {
  searchQuery: '',
  filters: {
    status: [],
    priority: [],
    phase: [],
  },
  sort: {
    field: 'phase',
    direction: 'asc',
  },
  settings: {
    showCompleted: true,
    compactMode: false,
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
