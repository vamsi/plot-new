// =============================================================================
// CONFIGURATION — Complexity & shape options for plot generation
// =============================================================================

export const COMPLEXITY_OPTIONS = [
  { value: 'auto', label: 'Auto', tasks: null },
  { value: 'simple', label: 'Simple', tasks: 8 },
  { value: 'medium', label: 'Medium', tasks: 20 },
  { value: 'complex', label: 'Complex', tasks: 45 },
] as const

export const SHAPE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'project', label: 'Action plan' },
  { value: 'checklist', label: 'List of items' },
  { value: 'calendar', label: 'Content calendar' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'curriculum', label: 'Curriculum' },
  { value: 'comparison', label: 'Comparison' },
  { value: 'tracker', label: 'Tracker' },
  { value: 'document', label: 'Document' },
] as const

export type Complexity = typeof COMPLEXITY_OPTIONS[number]['value']
export type Shape = typeof SHAPE_OPTIONS[number]['value']
