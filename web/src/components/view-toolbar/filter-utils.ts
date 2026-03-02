// =============================================================================
// FILTER & SORT UTILITIES
// Pure functions — no React dependencies
// =============================================================================

import type { Task, PropertyDefinition } from '@/types'
import { comparePropertyValues } from '@/components/plot-views/shared/utils'
import type { ViewConfig, SortState } from './types'

export function filterTasks(
  tasks: Task[],
  config: ViewConfig
): Task[] {
  const { searchQuery, filters, settings } = config

  return tasks.filter((task) => {
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      const matchesTitle = task.title.toLowerCase().includes(query)
      const matchesDescription = task.description?.toLowerCase().includes(query)
      if (!matchesTitle && !matchesDescription) return false
    }

    // Status filter
    if (filters.status.length > 0 && !filters.status.includes(task.status)) {
      return false
    }

    // Priority filter
    if (filters.priority.length > 0 && (!task.priority || !filters.priority.includes(task.priority))) {
      return false
    }

    // Custom property filters
    const customFilters = filters.customProperties || {}
    for (const [propId, selectedOptionIds] of Object.entries(customFilters)) {
      if (selectedOptionIds.length === 0) continue
      const propValue = task.properties?.[propId]
      // For select: check option.id
      const optionId = propValue?.option?.id
      if (!optionId || !selectedOptionIds.includes(optionId)) {
        return false
      }
    }

    // Show completed setting
    if (!settings.showCompleted && task.status === 'done') {
      return false
    }

    return true
  })
}

export function sortTasks(tasks: Task[], sort: SortState, _phases?: unknown[], propertyDefinitions?: PropertyDefinition[]): Task[] {
  const sorted = [...tasks].sort((a, b) => {
    let comparison = 0

    // Custom property sort
    if (sort.field.startsWith('prop:') && propertyDefinitions) {
      const propId = sort.field.slice(5)
      const propDef = propertyDefinitions.find(pd => pd.id === propId)
      if (propDef) {
        comparison = comparePropertyValues(a.properties?.[propId], b.properties?.[propId], propDef)
      }
    } else {
      switch (sort.field) {
        case 'title':
          comparison = a.title.localeCompare(b.title)
          break
        case 'status': {
          const statusOrder: Record<string, number> = { todo: 0, in_progress: 1, review: 2, done: 3 }
          comparison = (statusOrder[a.status] ?? 99) - (statusOrder[b.status] ?? 99)
          break
        }
        case 'priority': {
          const priorityOrder: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
          comparison = (a.priority ? (priorityOrder[a.priority] ?? 99) : 999) - (b.priority ? (priorityOrder[b.priority] ?? 99) : 999)
          break
        }
        case 'due_date': {
          const aDate = a.due_date ? new Date(a.due_date).getTime() : Infinity
          const bDate = b.due_date ? new Date(b.due_date).getTime() : Infinity
          comparison = aDate - bDate
          break
        }
        case 'assigned_to': {
          const aName = a.assigned_to_id || ''
          const bName = b.assigned_to_id || ''
          // Tasks without assignees sort last
          if (!aName && !bName) comparison = 0
          else if (!aName) comparison = 1
          else if (!bName) comparison = -1
          else comparison = aName.localeCompare(bName)
          break
        }
      }
    }

    return sort.direction === 'asc' ? comparison : -comparison
  })

  return sorted
}
