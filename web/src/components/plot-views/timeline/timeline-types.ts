// =============================================================================
// TIMELINE TYPES & CONFIG
// =============================================================================

import { TASK_ROW_HEIGHT } from '@/constants'

// ── Zoom Levels ──

export type ZoomLevel = 'week' | 'month' | 'quarter' | 'year'

export interface ZoomConfig {
  dayWidth: number
  daysToShow: number
  daysBefore: number
  navStep: number
}

export const ZOOM_CONFIGS: Record<ZoomLevel, ZoomConfig> = {
  week:    { dayWidth: 36, daysToShow: 120, daysBefore: 30,  navStep: 30  },
  month:   { dayWidth: 12, daysToShow: 240, daysBefore: 30,  navStep: 60  },
  quarter: { dayWidth: 4,  daysToShow: 548, daysBefore: 45,  navStep: 90  },
  year:    { dayWidth: 2,  daysToShow: 1095, daysBefore: 90, navStep: 365 },
} as const

/** Shared non-zoom constants */
export const TIMELINE_CONFIG = {
  dayWidth: 36,
  daysToShow: 120,
  daysBefore: 30,
  rowHeight: TASK_ROW_HEIGHT,
  headerHeight: 52,
  dragThreshold: 5,
  minLeftWidth: 180,
  maxLeftWidth: 500,
  defaultLeftWidth: 280,
  defaultDueDateSpan: 7,
  navStep: 30,
} as const

export type TimelineConfig = typeof TIMELINE_CONFIG

/** Immutable drag snapshot */
export interface DragState {
  taskId: string
  type: 'move' | 'resize-left' | 'resize-right'
  startX: number
  originalStartDay: number
  originalEndDay: number
  /** Integer, snapped to whole days */
  deltaDays: number
}

/** Info for a single rendered day column */
export interface DayInfo {
  date: Date
  isToday: boolean
  isWeekend: boolean
  dayLetter: string
  dayNum: number
  isFirstOfMonth: boolean
}

/** A month header spanning multiple day columns */
export interface MonthSpan {
  label: string
  span: number
}

/** Generic header span — used for all zoom-level groupings */
export interface HeaderSpan {
  label: string
  /** Width in days (number of day columns this span covers) */
  days: number
}

/** Range of days for a task bar (integer offsets from anchor) */
export interface DayRange {
  startDay: number
  endDay: number
}

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

export { DAY_LETTERS }
