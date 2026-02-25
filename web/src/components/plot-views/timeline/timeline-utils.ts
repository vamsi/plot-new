// =============================================================================
// TIMELINE UTILITIES — DST-proof coordinate math
// Pure functions, no React, easily testable.
// =============================================================================

import type { Task } from '@/types'
import type { DayInfo, DayRange, HeaderSpan, MonthSpan } from './timeline-types'
import { DAY_LETTERS, TIMELINE_CONFIG } from './timeline-types'

/**
 * DST-proof day difference using UTC to avoid timezone-related off-by-one errors.
 * Returns integer number of days from `a` to `b` (positive if b is after a).
 */
export function daysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcB - utcA) / 86_400_000)
}

/** Returns a new Date at local midnight, offset by `n` days. */
export function addDays(date: Date, n: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * Parses "YYYY-MM-DD" as a local date (avoids UTC shift).
 * Strings like "2024-03-15" parsed via `new Date()` become UTC midnight,
 * which can shift backward in western timezones.
 */
export function parseDateLocal(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Determines the anchor date from which all day offsets are computed.
 * Priority: plot.start_date > earliest task date (start_date or due_date) > today.
 */
export function resolveAnchor(plotStartDate?: string, tasks?: Task[]): Date {
  if (plotStartDate) {
    return parseDateLocal(plotStartDate)
  }

  // Fall back to earliest date across tasks (considering both start_date and due_date)
  if (tasks && tasks.length > 0) {
    let earliest: Date | null = null
    for (const c of tasks) {
      if (c.start_date) {
        const d = parseDateLocal(c.start_date)
        if (!earliest || d < earliest) earliest = d
      }
      if (c.due_date) {
        const d = parseDateLocal(c.due_date)
        if (!earliest || d < earliest) earliest = d
      }
    }
    if (earliest) return earliest
  }

  // Last resort: today
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return today
}

/**
 * Converts a task to its day range (integer offsets from anchor).
 * Uses start_date and due_date when available; falls back to a default span.
 * Returns null for tasks with no date info.
 */
export function taskToDayRange(task: Task, anchor: Date): DayRange | null {
  if (task.start_date && task.due_date) {
    const start = parseDateLocal(task.start_date)
    const due = parseDateLocal(task.due_date)
    return {
      startDay: daysBetween(anchor, start),
      endDay: daysBetween(anchor, due),
    }
  }

  if (task.due_date) {
    const due = parseDateLocal(task.due_date)
    const endDay = daysBetween(anchor, due)
    return {
      startDay: endDay - TIMELINE_CONFIG.defaultDueDateSpan,
      endDay,
    }
  }

  if (task.start_date) {
    const start = parseDateLocal(task.start_date)
    const startDay = daysBetween(anchor, start)
    return {
      startDay,
      endDay: startDay + TIMELINE_CONFIG.defaultDueDateSpan,
    }
  }

  return null
}

/**
 * Converts a day range to pixel coordinates.
 * Pure integer math — zero DST sensitivity.
 */
export function dayRangeToPixels(
  range: DayRange,
  viewStartDay: number,
  dayWidth: number,
): { left: number; width: number } {
  const left = (range.startDay - viewStartDay) * dayWidth
  const width = Math.max(dayWidth, (range.endDay - range.startDay) * dayWidth)
  return { left, width }
}

/** Generates the array of DayInfo for rendering day columns. */
export function buildDays(viewStartDate: Date, daysToShow: number): DayInfo[] {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return Array.from({ length: daysToShow }, (_, i) => {
    const date = addDays(viewStartDate, i)
    return {
      date,
      isToday: date.getTime() === today.getTime(),
      isWeekend: date.getDay() === 0 || date.getDay() === 6,
      dayLetter: DAY_LETTERS[date.getDay()],
      dayNum: date.getDate(),
      isFirstOfMonth: date.getDate() === 1,
    }
  })
}

/** Groups days into month spans for the header row. */
export function buildMonths(days: DayInfo[]): MonthSpan[] {
  const result: MonthSpan[] = []
  let cur = ''
  let count = 0

  for (let i = 0; i < days.length; i++) {
    const m = days[i].date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    if (m !== cur) {
      if (cur) result.push({ label: cur, span: count })
      cur = m
      count = 1
    } else {
      count++
    }
    if (i === days.length - 1) result.push({ label: cur, span: count })
  }
  return result
}

// =============================================================================
// ZOOM-AWARE UTILITIES
// =============================================================================

type GroupBy = 'day' | 'week' | 'month' | 'quarter' | 'year'

/** Returns the Monday of the ISO week containing `date`. */
export function getMonday(date: Date): Date {
  const d = new Date(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Returns ISO week number (1-53). */
export function getISOWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

/** Generates a grouping key for a date based on the groupBy level. */
function groupKey(date: Date, groupBy: GroupBy): string {
  const y = date.getFullYear()
  const m = date.getMonth()
  switch (groupBy) {
    case 'day':
      return `${y}-${m}-${date.getDate()}`
    case 'week': {
      const mon = getMonday(date)
      return `${mon.getFullYear()}-W${getISOWeek(mon)}`
    }
    case 'month':
      return `${y}-${String(m + 1).padStart(2, '0')}`
    case 'quarter':
      return `${y}-Q${Math.floor(m / 3) + 1}`
    case 'year':
      return `${y}`
  }
}

/** Generates a label for a group based on the groupBy level and the first date in the group. */
function groupLabel(date: Date, groupBy: GroupBy): string {
  const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const y = date.getFullYear()
  const m = date.getMonth()
  switch (groupBy) {
    case 'day':
      return `${date.getDate()}`
    case 'week': {
      const mon = getMonday(date)
      return `Mon ${mon.getDate()}`
    }
    case 'month':
      return `${MONTH_LONG[m]}`
    case 'quarter':
      return `Q${Math.floor(m / 3) + 1} ${y}`
    case 'year':
      return `${y}`
  }
}

/**
 * Builds header spans by grouping days into the specified groupBy level.
 * Generic replacement for buildMonths — works for day, week, month, quarter, year.
 */
export function buildHeaderSpans(days: DayInfo[], groupBy: GroupBy): HeaderSpan[] {
  if (days.length === 0) return []

  const result: HeaderSpan[] = []
  let curKey = groupKey(days[0].date, groupBy)
  let curLabel = groupLabel(days[0].date, groupBy)
  let count = 1

  for (let i = 1; i < days.length; i++) {
    const key = groupKey(days[i].date, groupBy)
    if (key !== curKey) {
      result.push({ label: curLabel, days: count })
      curKey = key
      curLabel = groupLabel(days[i].date, groupBy)
      count = 1
    } else {
      count++
    }
  }
  result.push({ label: curLabel, days: count })
  return result
}

/** Pixel positions for month boundary vertical lines. */
export interface MonthDivider {
  px: number
  label: string
}

/**
 * Computes absolute pixel positions for each month boundary within the day array.
 * Used at quarter/year zoom where individual day cells are not rendered.
 */
export function buildMonthDividers(days: DayInfo[], dayWidth: number): MonthDivider[] {
  const dividers: MonthDivider[] = []
  for (let i = 0; i < days.length; i++) {
    if (days[i].isFirstOfMonth) {
      dividers.push({
        px: i * dayWidth,
        label: days[i].date.toLocaleDateString('en-US', { month: 'short' }),
      })
    }
  }
  return dividers
}
