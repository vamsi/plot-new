// =============================================================================
// SHARED TYPES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Task, PlotCollaborator, PropertyDefinition, PropertyValueData } from '@/types'

/**
 * Minimal fields required by groupTasks().
 * Both Task and SharedTask satisfy this interface, eliminating the need for casts.
 */
export interface GroupableTask {
  id: string
  status: string
  priority: string | null
  properties: Record<string, PropertyValueData>
}

/** Variant for custom property editors: full (detail panel), compact (card), cell (grid) */
export type EditorVariant = 'full' | 'compact' | 'cell'

/** Shared props for all custom property sub-editors */
export interface BaseEditorProps {
  value?: PropertyValueData
  onValueChange: (data: Record<string, unknown> | null) => void
  variant: EditorVariant
}
import type { PropertiesVisibility, ViewSettings } from '@/components/plot'
import type { CreateTaskFormData } from '../create-task-dialog'

/**
 * Common props shared by all layout components.
 * Every layout receives the same data and callbacks.
 */
export interface LayoutProps {
  /** Plot ID — needed for property CRUD */
  plotId?: string
  /** Tasks to display (already filtered/sorted by parent) */
  tasks: Task[]
  /** Callback when user clicks a task to view details */
  onTaskClick: (taskId: string) => void
  /** Optional: Display tasks in compact mode */
  compactMode?: boolean
  /** Optional: Task ID to highlight with glow effect */
  highlightedCardId?: string | null
  /** Optional: Callback to persist task updates to the API */
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void
  /** Optional: Quick-add a task (title only) in a group */
  onTaskCreate?: (groupValue: string, title: string) => Promise<void>
  /** Optional: Create a task with full details via modal */
  onTaskCreateFull?: (data: CreateTaskFormData) => Promise<void>
  /** Optional: Callback to delete a task */
  onTaskDelete?: (taskId: string) => Promise<void>
  /** Optional: Plot collaborators for assignee selection */
  collaborators?: PlotCollaborator[]
  /** Optional: Which task properties to show/hide */
  properties?: PropertiesVisibility
  /** Optional: Plot start date (ISO string) — used by timeline for anchor */
  plotStartDate?: string
  /** Optional: Property definitions for dynamic grouping/filtering */
  propertyDefinitions?: PropertyDefinition[]
  /** Optional: Current view settings (groupBy, etc.) */
  viewSettings?: ViewSettings
  /** Optional: Callback to update a custom property value on a task */
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  /** Optional: Callback when user wants to refine a group with AI */
  onRefineGroup?: (group: TaskGroup) => void
}

/**
 * A group of tasks, produced by groupTasks().
 * Used by Board (columns), List (collapsible sections), and Grid (group header rows).
 * Generic over T so read-only views can use SharedTask without casts.
 */
export interface TaskGroup<T extends GroupableTask = Task> {
  /** Unique group identifier (status value, priority value, option id, or '__ungrouped__') */
  id: string
  /** Display label */
  label: string
  /** Optional color indicator (hex) */
  color?: string
  /** Tasks belonging to this group */
  tasks: T[]
  /** Which task field this group corresponds to */
  fieldKey: 'status' | 'priority' | 'none' | string  // string for `prop:{id}`
  /** Value to assign when a task is dragged into this group */
  fieldValue: string | undefined
  /** Completion percentage */
  progress: number
  /** Extra data for group display */
  meta?: Record<string, unknown>
}

/**
 * Callback signature for updating task properties inline.
 * Used by interactive property editors.
 */
export type TaskUpdateHandler = (taskId: string, updates: Partial<Task>) => void

/**
 * Props for individual task/row components that support inline editing.
 */
export interface EditableTaskProps {
  task: Task
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  isDragging?: boolean
}
