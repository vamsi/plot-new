// =============================================================================
// VIEW TOOLBAR — TYPES & CONSTANTS
// =============================================================================

import type { LayoutType } from '@/types'

// =============================================================================
// TYPES
// =============================================================================

export interface FilterState {
  status: string[]
  priority: string[]
  customProperties: Record<string, string[]>
}

export interface SortState {
  field: string  // 'title' | 'status' | ... | `prop:${propDefId}`
  direction: 'asc' | 'desc'
}

export interface PropertiesVisibility {
  checkbox: boolean
  task_key: boolean
  status: boolean
  priority: boolean
  due_date: boolean
  artifacts: boolean
  assignee: boolean
  [propertyId: string]: boolean
}

export interface ViewSettings {
  showCompleted: boolean
  compactMode: boolean
  groupBy: string  // 'status' | 'priority' | 'none' | `prop:${propDefId}`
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

// =============================================================================
// CONSTANTS
// =============================================================================

export const STATUS_OPTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'Doing' },
  { value: 'review', label: 'Review' },
  { value: 'done', label: 'Done' },
]

export const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

export const SORT_OPTIONS = [
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'due_date', label: 'Due Date' },
  { value: 'assigned_to', label: 'Assignee' },
] as const

export const PROPERTY_LABELS: Record<string, string> = {
  task_key: 'Key',
  status: 'Status',
  priority: 'Priority',
  due_date: 'Due date',
  artifacts: 'Artifacts',
  assignee: 'Assignee',
}

export const DEFAULT_PROPERTIES: PropertiesVisibility = {
  checkbox: false,
  task_key: false,
  status: true,
  priority: true,
  due_date: true,
  artifacts: true,
  assignee: true,
}

// =============================================================================
// DEFAULT VALUES
// =============================================================================

export const DEFAULT_VIEW_CONFIG: ViewConfig = {
  searchQuery: '',
  filters: {
    status: [],
    priority: [],
    customProperties: {},
  },
  sort: {
    field: 'status',
    direction: 'asc',
  },
  settings: {
    showCompleted: true,
    compactMode: false,
    groupBy: 'status',
    properties: { ...DEFAULT_PROPERTIES },
  },
}

// Creates the default views (Board, List, Calendar, Timeline, Grid)
// These are just views with default names and layouts
export function createDefaultViews(): View[] {
  return [
    { id: 'view-board', name: 'Board', layout: 'board', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-list', name: 'List', layout: 'list', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-calendar', name: 'Calendar', layout: 'calendar', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-timeline', name: 'Timeline', layout: 'timeline', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    { id: 'view-grid', name: 'Grid', layout: 'grid', config: { ...DEFAULT_VIEW_CONFIG }, isDefault: true },
    {
      id: 'view-graph',
      name: 'Graph',
      layout: 'graph',
      config: {
        ...DEFAULT_VIEW_CONFIG,
        settings: { ...DEFAULT_VIEW_CONFIG.settings, groupBy: 'none' },
      },
      isDefault: true,
    },
  ]
}
