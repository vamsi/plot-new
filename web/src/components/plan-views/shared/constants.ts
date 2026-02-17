// =============================================================================
// SHARED CONSTANTS FOR LAYOUT COMPONENTS
// =============================================================================

/**
 * Status options for task cards.
 * Used in dropdowns and badges across all layouts.
 */
export const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog', badgeClass: 'bg-muted text-muted-foreground', textClass: 'text-status-backlog' },
  { value: 'in_progress', label: 'In Progress', badgeClass: 'bg-status-in-progress/15 text-status-in-progress', textClass: 'text-status-in-progress' },
  { value: 'done', label: 'Done', badgeClass: 'bg-status-done/15 text-status-done', textClass: 'text-status-done' },
  { value: 'blocked', label: 'Blocked', badgeClass: 'bg-status-blocked/15 text-status-blocked', textClass: 'text-status-blocked' },
] as const

/**
 * Priority options for task cards.
 * Used in dropdowns and badges across all layouts.
 */
export const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical', className: 'text-priority-critical' },
  { value: 'high', label: 'High', className: 'text-priority-high' },
  { value: 'medium', label: 'Medium', className: 'text-priority-medium' },
  { value: 'low', label: 'Low', className: 'text-priority-low' },
] as const

/**
 * Color palette for plan phases.
 * Used in phase settings dialog and outline phase color picker.
 */
export const PHASE_COLORS = [
  '#6366f1', '#8b5cf6', '#a855f7', '#ec4899',
  '#f43f5e', '#ef4444', '#f97316', '#f59e0b',
  '#eab308', '#84cc16', '#22c55e', '#10b981',
  '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6',
  '#6b7280', '#78716c',
]

/**
 * Quick date presets for due date pickers.
 */
export function getDatePresets() {
  const today = new Date()

  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const nextWeek = new Date(today)
  nextWeek.setDate(nextWeek.getDate() + 7)

  const nextMonth = new Date(today)
  nextMonth.setMonth(nextMonth.getMonth() + 1)

  return {
    today,
    tomorrow,
    nextWeek,
    nextMonth,
  }
}

/**
 * Helper to get status config by value.
 */
export function getStatusConfig(status: string) {
  return STATUS_OPTIONS.find(o => o.value === status) ?? STATUS_OPTIONS[0]
}

/**
 * Helper to get priority config by value.
 */
export function getPriorityConfig(priority: string) {
  return PRIORITY_OPTIONS.find(o => o.value === priority) ?? PRIORITY_OPTIONS[2]
}
