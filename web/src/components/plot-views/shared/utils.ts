// =============================================================================
// SHARED UTILITIES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Task, PropertyDefinition, PropertyValueData, PropertyType } from '@/types'
import type { TaskGroup } from './types'
import { getStatusOptions, getPriorityOptions } from './constants'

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
export function calculateProgress(tasks: { status: string }[]): number {
  if (tasks.length === 0) return 0
  const doneCount = tasks.filter(t => t.status === 'done').length
  return Math.round((doneCount / tasks.length) * 100)
}

/**
 * Returns the CSS custom property value for a status.
 * Use with inline `style` when Tailwind classes aren't suitable (e.g. border-left-color).
 */
export function getStatusCSSColor(status: string): string {
  switch (status) {
    case 'in_progress': return 'var(--status-doing)'
    case 'done': return 'var(--status-done)'
    case 'review': return 'var(--status-review)'
    default: return 'var(--muted-foreground)'
  }
}

/**
 * Gets the appropriate status color class based on progress.
 */
export function getProgressColorClass(progress: number): string {
  if (progress >= 80) return 'text-status-done'
  if (progress > 0) return 'text-status-doing'
  return 'text-status-todo'
}

/**
 * Convert a label string to a URL-safe slug.
 * Used for property option values and property slugs.
 */
export function toSlug(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Get a display string for a property value, based on its type.
 * Centralizes the logic so consumers don't re-derive display text.
 */
export function getPropertyDisplayValue(
  value: PropertyValueData | undefined,
  type: PropertyType,
): string {
  if (!value) return ''

  switch (type) {
    case 'text':
    case 'url':
      return String(value.text || value.value || '')
    case 'number':
      return value.number !== undefined ? String(value.number)
        : typeof value.value === 'number' ? String(value.value) : ''
    case 'date':
      return value.date || (typeof value.value === 'string' ? value.value : '')
    case 'checkbox':
      return (value.bool ?? value.value) ? 'Yes' : 'No'
    case 'select':
      return value.option?.label || ''
    case 'multi_select':
      if (value.options?.length) return value.options.map(o => o.label).join(', ')
      return ''
    case 'person':
      return value.user_id || ''
    default:
      return String(value.value || '')
  }
}

/**
 * Compare two property values for sorting purposes.
 * Returns negative if a < b, positive if a > b, 0 if equal.
 */
export function comparePropertyValues(
  a: PropertyValueData | undefined,
  b: PropertyValueData | undefined,
  propDef: PropertyDefinition,
): number {
  // Nulls sort last
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1

  switch (propDef.property_type) {
    case 'text':
    case 'url':
      return (String(a.text || a.value || '')).localeCompare(String(b.text || b.value || ''))

    case 'number':
      return (Number(a.number ?? a.value ?? 0)) - (Number(b.number ?? b.value ?? 0))

    case 'date': {
      const dateA = a.date || String(a.value || '')
      const dateB = b.date || String(b.value || '')
      if (!dateA && !dateB) return 0
      if (!dateA) return 1
      if (!dateB) return -1
      return new Date(dateA).getTime() - new Date(dateB).getTime()
    }

    case 'checkbox':
      return ((a.bool ?? a.value) ? 1 : 0) - ((b.bool ?? b.value) ? 1 : 0)

    case 'select': {
      // Sort by option order within the definition
      const optA = propDef.options.find(o => o.id === a.option?.id)
      const optB = propDef.options.find(o => o.id === b.option?.id)
      return (optA?.order ?? 999) - (optB?.order ?? 999)
    }

    case 'multi_select':
      // Sort by number of selections
      return 0

    case 'person':
      return String(a.user_id || '').localeCompare(String(b.user_id || ''))

    default:
      return 0
  }
}

// =============================================================================
// GROUP TASKS
// =============================================================================

interface GroupTasksInput {
  tasks: Task[]
  groupBy: string   // 'status' | 'priority' | 'none' | `prop:${id}`
  propertyDefinitions?: PropertyDefinition[]
  /** Primary grouping property ID — used to translate legacy 'phase' groupBy */
  primaryPropertyId?: string
}

/**
 * Groups tasks according to the selected groupBy setting.
 * Always returns all groups (even empty ones) so they serve as DnD targets.
 */
export function groupTasks({ tasks, groupBy, propertyDefinitions, primaryPropertyId }: GroupTasksInput): TaskGroup[] {
  // Backward compat: saved views may still have groupBy === 'phase'.
  // Translate to the plot's primary grouping property if available.
  let effectiveGroupBy = groupBy
  if (effectiveGroupBy === 'phase' && primaryPropertyId) {
    effectiveGroupBy = `prop:${primaryPropertyId}`
  } else if (effectiveGroupBy === 'phase') {
    effectiveGroupBy = 'none'
  }

  if (effectiveGroupBy === 'none' || !effectiveGroupBy) {
    return [{
      id: '__all__',
      label: 'All Tasks',
      tasks,
      fieldKey: 'none',
      fieldValue: undefined,
      progress: calculateProgress(tasks),
    }]
  }

  if (effectiveGroupBy === 'status') {
    return groupByStatus(tasks, propertyDefinitions)
  }

  if (effectiveGroupBy === 'priority') {
    return groupByPriority(tasks, propertyDefinitions)
  }

  // Custom property: `prop:{id}`
  if (effectiveGroupBy.startsWith('prop:')) {
    const propId = effectiveGroupBy.slice(5)
    const propDef = propertyDefinitions?.find(pd => pd.id === propId)
    if (propDef && propDef.property_type === 'select') {
      return groupBySelectProperty(tasks, propDef)
    }
    // Unsupported property type — fall back to single group
    return [{
      id: '__all__',
      label: 'All Tasks',
      tasks,
      fieldKey: effectiveGroupBy,
      fieldValue: undefined,
      progress: calculateProgress(tasks),
    }]
  }

  // Unknown groupBy — single group
  return [{
    id: '__all__',
    label: 'All Tasks',
    tasks,
    fieldKey: 'none',
    fieldValue: undefined,
    progress: calculateProgress(tasks),
  }]
}

function groupByStatus(tasks: Task[], propertyDefinitions?: PropertyDefinition[]): TaskGroup[] {
  const resolvedOptions = getStatusOptions(propertyDefinitions)
  const tasksByStatus = new Map<string, Task[]>()
  for (const opt of resolvedOptions) {
    tasksByStatus.set(opt.value, [])
  }

  for (const task of tasks) {
    const bucket = tasksByStatus.get(task.status)
    if (bucket) {
      bucket.push(task)
    } else {
      // Unknown status — put in first bucket
      tasksByStatus.get(resolvedOptions[0].value)!.push(task)
    }
  }

  return resolvedOptions.map(opt => {
    const groupTasks = tasksByStatus.get(opt.value) ?? []
    return {
      id: opt.value,
      label: opt.label,
      color: undefined,
      tasks: groupTasks,
      fieldKey: 'status',
      fieldValue: opt.value,
      progress: calculateProgress(groupTasks),
      meta: { badgeClass: opt.badgeClass, textClass: opt.textClass },
    }
  })
}

function groupByPriority(tasks: Task[], propertyDefinitions?: PropertyDefinition[]): TaskGroup[] {
  const resolvedOptions = getPriorityOptions(propertyDefinitions)
  const tasksByPriority = new Map<string, Task[]>()
  for (const opt of resolvedOptions) {
    tasksByPriority.set(opt.value, [])
  }
  const noPriority: Task[] = []

  for (const task of tasks) {
    if (!task.priority) {
      noPriority.push(task)
      continue
    }
    const bucket = tasksByPriority.get(task.priority)
    if (bucket) {
      bucket.push(task)
    } else {
      noPriority.push(task)
    }
  }

  const groups: TaskGroup[] = resolvedOptions.map(opt => {
    const groupTasks = tasksByPriority.get(opt.value) ?? []
    return {
      id: opt.value,
      label: opt.label,
      color: undefined,
      tasks: groupTasks,
      fieldKey: 'priority',
      fieldValue: opt.value,
      progress: calculateProgress(groupTasks),
      meta: { className: opt.className },
    }
  })

  if (noPriority.length > 0) {
    groups.push({
      id: '__no_priority__',
      label: 'No Priority',
      color: undefined,
      tasks: noPriority,
      fieldKey: 'priority',
      fieldValue: undefined,
      progress: calculateProgress(noPriority),
    })
  }

  return groups
}

function groupBySelectProperty(tasks: Task[], propDef: PropertyDefinition): TaskGroup[] {
  const options = [...propDef.options].sort((a, b) => a.order - b.order)
  const tasksByOption = new Map<string, Task[]>()
  for (const opt of options) {
    tasksByOption.set(opt.id, [])
  }
  const uncategorized: Task[] = []

  for (const task of tasks) {
    const propValue = task.properties?.[propDef.id]
    const optionId = propValue?.option?.id
    if (optionId && tasksByOption.has(optionId)) {
      tasksByOption.get(optionId)!.push(task)
    } else {
      uncategorized.push(task)
    }
  }

  const groups: TaskGroup[] = options.map(opt => {
    const groupTasks = tasksByOption.get(opt.id) ?? []
    return {
      id: opt.id,
      label: opt.label,
      color: opt.color,
      tasks: groupTasks,
      fieldKey: `prop:${propDef.id}`,
      fieldValue: opt.id,
      progress: calculateProgress(groupTasks),
    }
  })

  if (uncategorized.length > 0) {
    groups.push({
      id: '__uncategorized__',
      label: 'Uncategorized',
      tasks: uncategorized,
      fieldKey: `prop:${propDef.id}`,
      fieldValue: undefined,
      progress: calculateProgress(uncategorized),
    })
  }

  return groups
}
