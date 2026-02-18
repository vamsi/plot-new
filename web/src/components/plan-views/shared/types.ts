// =============================================================================
// SHARED TYPES FOR LAYOUT COMPONENTS
// =============================================================================

import type { Task, Phase, PlanCollaborator, PropertyDefinition } from '@/types'
import type { PropertiesVisibility } from '@/components/plan'
import type { CreateTaskFormData } from '../create-task-dialog'

/**
 * Common props shared by all layout components.
 * Every layout receives the same data and callbacks.
 */
export interface LayoutProps {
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
