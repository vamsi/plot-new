// =============================================================================
// SHARED CONSTANTS FOR LAYOUT COMPONENTS
// =============================================================================

import {
  Type,
  Hash,
  ChevronDown,
  Tags,
  Calendar,
  CheckSquare,
  Link2,
  User,
  type LucideIcon,
} from 'lucide-react'
import type { PropertyDefinition } from '@/types'

/**
 * Configuration map for custom property types.
 * Maps each property type to its display metadata.
 */
export const PROPERTY_TYPE_CONFIG: Record<string, {
  label: string
  icon: LucideIcon
  description: string
  width: string
}> = {
  text:         { label: 'Text',         icon: Type,        description: 'Plain text',       width: 'w-40' },
  number:       { label: 'Number',       icon: Hash,        description: 'Numeric value',    width: 'w-24' },
  select:       { label: 'Select',       icon: ChevronDown, description: 'Single option',    width: 'w-36' },
  multi_select: { label: 'Multi Select', icon: Tags,        description: 'Multiple options', width: 'w-36' },
  date:         { label: 'Date',         icon: Calendar,    description: 'Date value',       width: 'w-28' },
  checkbox:     { label: 'Checkbox',     icon: CheckSquare, description: 'True or false',    width: 'w-16' },
  url:          { label: 'URL',          icon: Link2,       description: 'Web address',      width: 'w-40' },
  person:       { label: 'Person',       icon: User,        description: 'Team member',      width: 'w-28' },
}

/**
 * Status options for tasks.
 * Used in dropdowns and badges across all layouts.
 */
export const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog', badgeClass: 'bg-muted text-muted-foreground', textClass: 'text-status-backlog', dotClass: 'bg-muted-foreground/40' },
  { value: 'in_progress', label: 'In Progress', badgeClass: 'bg-status-in-progress/15 text-status-in-progress', textClass: 'text-status-in-progress', dotClass: 'bg-status-in-progress' },
  { value: 'done', label: 'Done', badgeClass: 'bg-status-done/15 text-status-done', textClass: 'text-status-done', dotClass: 'bg-status-done' },
  { value: 'blocked', label: 'Blocked', badgeClass: 'bg-status-blocked/15 text-status-blocked', textClass: 'text-status-blocked', dotClass: 'bg-status-blocked' },
] as const

/**
 * Priority options for tasks.
 * Used in dropdowns and badges across all layouts.
 */
export const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical', className: 'text-priority-critical' },
  { value: 'high', label: 'High', className: 'text-priority-high' },
  { value: 'medium', label: 'Medium', className: 'text-priority-medium' },
  { value: 'low', label: 'Low', className: 'text-priority-low' },
] as const

/**
 * Color palette for select option dots and color pickers.
 */
export const OPTION_COLORS = [
  '#6366f1', '#8b5cf6', '#a855f7', '#ec4899',
  '#f43f5e', '#ef4444', '#f97316', '#f59e0b',
  '#eab308', '#84cc16', '#22c55e', '#10b981',
  '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6',
  '#6b7280', '#78716c',
]

/** @deprecated Use OPTION_COLORS instead */
export const PHASE_COLORS = OPTION_COLORS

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

/**
 * Resolve status options from system property definitions, falling back to hardcoded defaults.
 * When a plot has a "status" system property with custom options, those are used instead.
 */
export function getStatusOptions(propertyDefs?: PropertyDefinition[]): typeof STATUS_OPTIONS {
  if (!propertyDefs) return STATUS_OPTIONS
  const statusDef = propertyDefs.find(pd => pd.system_key === 'status')
  if (!statusDef?.options?.length) return STATUS_OPTIONS
  return statusDef.options.map(opt => {
    const fallback = STATUS_OPTIONS.find(s => s.value === opt.value)
    return {
      value: opt.value,
      label: opt.label,
      badgeClass: fallback?.badgeClass || 'bg-muted text-muted-foreground',
      textClass: fallback?.textClass || 'text-muted-foreground',
      dotClass: fallback?.dotClass || 'bg-muted-foreground/40',
    }
  }) as unknown as typeof STATUS_OPTIONS
}

/**
 * Resolve priority options from system property definitions, falling back to hardcoded defaults.
 * When a plot has a "priority" system property with custom options, those are used instead.
 */
export function getPriorityOptions(propertyDefs?: PropertyDefinition[]): typeof PRIORITY_OPTIONS {
  if (!propertyDefs) return PRIORITY_OPTIONS
  const priorityDef = propertyDefs.find(pd => pd.system_key === 'priority')
  if (!priorityDef?.options?.length) return PRIORITY_OPTIONS
  return priorityDef.options.map(opt => {
    const fallback = PRIORITY_OPTIONS.find(p => p.value === opt.value)
    return {
      value: opt.value,
      label: opt.label,
      className: fallback?.className || 'text-muted-foreground',
    }
  }) as unknown as typeof PRIORITY_OPTIONS
}
