// =============================================================================
// SHARED UTILITIES FOR LAYOUT COMPONENTS
// =============================================================================

/**
 * Formats a budget amount as a compact currency string.
 * @example formatBudget(1500) => "$1.5k"
 * @example formatBudget(500) => "$500"
 */
export function formatBudget(amount: number): string {
  if (amount >= 1000) {
    const thousands = amount / 1000
    // Show decimal only if not a whole number
    return `$${thousands % 1 === 0 ? thousands.toFixed(0) : thousands.toFixed(1)}k`
  }
  return `$${amount}`
}

/**
 * Formats a date string to a short display format.
 * @example formatShortDate("2024-03-15") => "Mar 15"
 */
export function formatShortDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

/**
 * Formats a Date object to ISO date string (YYYY-MM-DD) using local timezone.
 * Note: We use local date components, NOT toISOString(), to avoid UTC conversion
 * which can shift dates backward in timezones ahead of UTC.
 */
export function toISODateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Checks if a due date is overdue (in the past).
 */
export function isOverdue(dueDate: string | undefined, status: string): boolean {
  if (!dueDate || status === 'done') return false
  return new Date(dueDate) < new Date()
}

/**
 * Creates a unique date key for calendar/date grouping.
 * @example formatDateKey(new Date(2024, 2, 15)) => "2024-2-15"
 */
export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

/**
 * Calculates progress percentage for a group of tasks.
 */
export function calculateProgress(tasks: { status: string; is_done?: boolean }[]): number {
  if (tasks.length === 0) return 0
  const doneCount = tasks.filter(t => t.is_done ?? t.status === 'done').length
  return Math.round((doneCount / tasks.length) * 100)
}

/**
 * Gets the appropriate status color class based on progress.
 */
export function getProgressColorClass(progress: number): string {
  if (progress >= 80) return 'text-status-done'
  if (progress > 0) return 'text-status-in-progress'
  return 'text-status-backlog'
}
