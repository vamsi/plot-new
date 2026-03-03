// =============================================================================
// LAYOUT CONSTANTS
// Defines the available layouts for displaying plan data
// =============================================================================

import {
  BoardIcon,
  ListIcon,
  CalendarIcon,
  TimelineIcon,
  GridIcon,
  GraphIcon,
} from '@/components/icons'
import type { LayoutType } from '@/types'

export interface LayoutDefinition {
  id: LayoutType
  icon: typeof BoardIcon
  label: string
}

export const LAYOUTS: LayoutDefinition[] = [
  { id: 'board', icon: BoardIcon, label: 'Board' },
  { id: 'list', icon: ListIcon, label: 'List' },
  { id: 'calendar', icon: CalendarIcon, label: 'Calendar' },
  { id: 'timeline', icon: TimelineIcon, label: 'Timeline' },
  { id: 'grid', icon: GridIcon, label: 'Grid' },
  { id: 'graph', icon: GraphIcon, label: 'Graph' },
]

// For GeneratingPage with animation delays
export const LAYOUTS_WITH_DELAY = LAYOUTS.map((layout, index) => ({
  ...layout,
  delay: index * 150,
}))

// Legacy aliases for backward compatibility
export const VIEWS = LAYOUTS
export const VIEWS_WITH_DELAY = LAYOUTS_WITH_DELAY
export type ViewDefinition = LayoutDefinition
