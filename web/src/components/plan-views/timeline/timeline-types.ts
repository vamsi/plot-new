// =============================================================================
// TIMELINE TYPES & CONFIG
// =============================================================================

/** All magic numbers in one place */
export const TIMELINE_CONFIG = {
  dayWidth: 36,
  daysToShow: 120,
  daysBefore: 30,
  rowHeight: 40,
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
  cardId: string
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

/** Range of days for a card bar (integer offsets from anchor) */
export interface DayRange {
  startDay: number
  endDay: number
}

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

export { DAY_LETTERS }
