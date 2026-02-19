// =============================================================================
// SHARED TYPES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Task, Phase, PlanCollaborator, PropertyDefinition, PropertyValueData } from '@/types'

/** Variant for custom property editors: full (detail panel), compact (card), cell (grid) */
export type EditorVariant = 'full' | 'compact' | 'cell'

/** Shared props for all custom property sub-editors */
export interface BaseEditorProps {
  value?: PropertyValueData
  onValueChange: (data: Record<string, unknown> | null) => void
  variant: EditorVariant
}
import type { PropertiesVisibility, ViewSettings } from '@/components/plan'
import type { CreateTaskFormData } from '../create-task-dialog'

/**
 * Common props shared by all layout components.
 * Every layout receives the same data and callbacks.
 */
export interface LayoutProps {
  /** Plan ID — needed for property CRUD */
  planId?: string
  /** Project phases for grouping/organizing tasks */
  phases: Phase[]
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
  /** Optional: Quick-add a task (title only) in a phase */
  onTaskCreate?: (phase: string, title: string) => Promise<void>
  /** Optional: Create a task with full details via modal */
  onTaskCreateFull?: (data: CreateTaskFormData) => Promise<void>
  /** Optional: Callback to delete a task */
  onTaskDelete?: (taskId: string) => Promise<void>
  /** Optional: Plan collaborators for assignee selection */
  collaborators?: PlanCollaborator[]
  /** Optional: Which task properties to show/hide */
  properties?: PropertiesVisibility
  /** Optional: Plan start date (ISO string) — used by timeline for anchor */
  planStartDate?: string
  /** Optional: Property definitions for dynamic grouping/filtering */
  propertyDefinitions?: PropertyDefinition[]
  /** Optional: Current view settings (groupBy, etc.) */
  viewSettings?: ViewSettings
  /** Optional: Callback to update a custom property value on a task */
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
}

/**
 * A group of tasks, produced by groupTasks().
 * Used by Board (columns), List (collapsible sections), and Grid (group header rows).
 */
export interface TaskGroup {
  /** Unique group identifier (phase id, status value, priority value, option id, or '__ungrouped__') */
  id: string
  /** Display label */
  label: string
  /** Optional color indicator (hex) */
  color?: string
  /** Tasks belonging to this group */
  tasks: Task[]
  /** Which task field this group corresponds to */
  fieldKey: 'phase_id' | 'status' | 'priority' | string  // string for `prop:{id}`
  /** Value to assign when a task is dragged into this group */
  fieldValue: string | undefined
  /** Completion percentage */
  progress: number
  /** Extra data (e.g., phase.weeks for phase groups) */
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
