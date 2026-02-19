// =============================================================================
// SHARED UTILITIES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Task, Phase, PropertyDefinition, PropertyValueData, PropertyType } from '@/types'
import type { TaskGroup } from './types'
import { STATUS_OPTIONS, PRIORITY_OPTIONS } from './constants'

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
 * Returns the CSS custom property value for a status.
 * Use with inline `style` when Tailwind classes aren't suitable (e.g. border-left-color).
 */
export function getStatusCSSColor(status: string): string {
  switch (status) {
    case 'in_progress': return 'var(--status-in-progress)'
    case 'done': return 'var(--status-done)'
    case 'blocked': return 'var(--status-blocked)'
    default: return 'var(--muted-foreground)'
  }
}

/**
 * Gets the appropriate status color class based on progress.
 */
export function getProgressColorClass(progress: number): string {
  if (progress >= 80) return 'text-status-done'
  if (progress > 0) return 'text-status-in-progress'
  return 'text-status-backlog'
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
  groupBy: string   // 'phase' | 'status' | 'priority' | 'none' | `prop:${id}`
  phases: Phase[]
  propertyDefinitions?: PropertyDefinition[]
}

/**
 * Groups tasks according to the selected groupBy setting.
 * Always returns all groups (even empty ones) so they serve as DnD targets.
 */
export function groupTasks({ tasks, groupBy, phases, propertyDefinitions }: GroupTasksInput): TaskGroup[] {
  if (groupBy === 'none' || !groupBy) {
    return [{
      id: '__all__',
      label: 'All Tasks',
      tasks,
      fieldKey: 'phase_id',
      fieldValue: undefined,
      progress: calculateProgress(tasks),
    }]
  }

  if (groupBy === 'phase') {
    return groupByPhase(tasks, phases)
  }

  if (groupBy === 'status') {
    return groupByStatus(tasks)
  }

  if (groupBy === 'priority') {
    return groupByPriority(tasks)
  }

  // Custom property: `prop:{id}`
  if (groupBy.startsWith('prop:')) {
    const propId = groupBy.slice(5)
    const propDef = propertyDefinitions?.find(pd => pd.id === propId)
    if (propDef && propDef.property_type === 'select') {
      return groupBySelectProperty(tasks, propDef)
    }
    // Unsupported property type — fall back to single group
    return [{
      id: '__all__',
      label: 'All Tasks',
      tasks,
      fieldKey: groupBy,
      fieldValue: undefined,
      progress: calculateProgress(tasks),
    }]
  }

  // Unknown groupBy — single group
  return [{
    id: '__all__',
    label: 'All Tasks',
    tasks,
    fieldKey: 'phase_id',
    fieldValue: undefined,
    progress: calculateProgress(tasks),
  }]
}

function groupByPhase(tasks: Task[], phases: Phase[]): TaskGroup[] {
  const tasksByPhase = new Map<string, Task[]>()
  for (const phase of phases) {
    tasksByPhase.set(phase.id, [])
  }
  const orphans: Task[] = []

  for (const task of tasks) {
    if (task.phase_id && tasksByPhase.has(task.phase_id)) {
      tasksByPhase.get(task.phase_id)!.push(task)
    } else {
      orphans.push(task)
    }
  }

  const groups: TaskGroup[] = phases.map(phase => {
    const phaseTasks = tasksByPhase.get(phase.id) ?? []
    return {
      id: phase.id,
      label: phase.name,
      color: phase.color,
      tasks: phaseTasks,
      fieldKey: 'phase_id',
      fieldValue: phase.id,
      progress: phase.progress ?? calculateProgress(phaseTasks),
      meta: { weeks: phase.weeks },
    }
  })

  if (orphans.length > 0) {
    groups.push({
      id: '__no_phase__',
      label: 'No Phase',
      tasks: orphans,
      fieldKey: 'phase_id',
      fieldValue: undefined,
      progress: calculateProgress(orphans),
    })
  }

  return groups
}

function groupByStatus(tasks: Task[]): TaskGroup[] {
  const tasksByStatus = new Map<string, Task[]>()
  for (const opt of STATUS_OPTIONS) {
    tasksByStatus.set(opt.value, [])
  }

  for (const task of tasks) {
    const bucket = tasksByStatus.get(task.status)
    if (bucket) {
      bucket.push(task)
    } else {
      // Unknown status — put in first bucket
      tasksByStatus.get(STATUS_OPTIONS[0].value)!.push(task)
    }
  }

  return STATUS_OPTIONS.map(opt => {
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

function groupByPriority(tasks: Task[]): TaskGroup[] {
  const tasksByPriority = new Map<string, Task[]>()
  for (const opt of PRIORITY_OPTIONS) {
    tasksByPriority.set(opt.value, [])
  }

  for (const task of tasks) {
    const bucket = tasksByPriority.get(task.priority)
    if (bucket) {
      bucket.push(task)
    } else {
      tasksByPriority.get(PRIORITY_OPTIONS[2].value)!.push(task)
    }
  }

  return PRIORITY_OPTIONS.map(opt => {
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
