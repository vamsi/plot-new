// =============================================================================
// TIMELINE UTILITIES — DST-proof coordinate math
// Pure functions, no React, easily testable.
// =============================================================================

import type { Card } from '@/types'
import type { DayInfo, DayRange, MonthSpan } from './timeline-types'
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
 * Priority: plan.start_date > earliest card due_date > today.
 */
export function resolveAnchor(planStartDate?: string, cards?: Card[]): Date {
  if (planStartDate) {
    return parseDateLocal(planStartDate)
  }

  // Fall back to earliest due_date across cards
  if (cards && cards.length > 0) {
    let earliest: Date | null = null
    for (const c of cards) {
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
 * Converts a card to its day range (integer offsets from anchor).
 * Handles both start_day/end_day cards and due_date-only cards.
 * Returns null for cards with no date info (no bar rendered).
 */
export function cardToDayRange(card: Card, anchor: Date): DayRange | null {
  if (card.start_day != null && card.end_day != null) {
    return { startDay: card.start_day, endDay: card.end_day }
  }

  if (card.due_date) {
    const due = parseDateLocal(card.due_date)
    const endDay = daysBetween(anchor, due)
    return {
      startDay: endDay - TIMELINE_CONFIG.defaultDueDateSpan,
      endDay,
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
