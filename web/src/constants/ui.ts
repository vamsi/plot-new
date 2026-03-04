// =============================================================================
// UI CONSTANTS
// Shared dimensions, colors, and UI configuration
// =============================================================================

import { TableIcon, MailIcon, ChecklistIcon, DocumentIcon, CodeIcon, ImageIcon } from '@/components/icons'

// =============================================================================
// PANEL DIMENSIONS
// =============================================================================

export const AGENT_PANEL = {
  MIN_WIDTH: 320,
  MAX_WIDTH: 520,
  DEFAULT_WIDTH: 380,
  MIN_HEIGHT: 200,
  MAX_HEIGHT: 600,
  DEFAULT_HEIGHT: 400,
  COLLAPSED_HEIGHT: 44,
} as const

export const TASK_PANEL = {
  MIN_WIDTH: 380,
  MAX_WIDTH: 700,
  DEFAULT_WIDTH: 480,
} as const

export const INSIGHTS_PANEL = {
  WIDTH: 320,
} as const

// =============================================================================
// TASK DIMENSIONS
// =============================================================================

/** Unified task row height used across list, grid, and timeline views */
export const TASK_ROW_HEIGHT = 42

export const TASK = {
  ROW_HEIGHT: TASK_ROW_HEIGHT,
  HEADER_HEIGHT: 36,
  COLUMN_WIDTH: 300,
  GAP: 10,
} as const

export const GRID_VIEW = {
  ROW_HEIGHT: TASK_ROW_HEIGHT,
  HEADER_HEIGHT: 36,
  TITLE_DEFAULT_WIDTH: 260,
} as const

/** Default pixel widths for grid columns, shared between authenticated and read-only views */
export const GRID_COL_WIDTHS = {
  system: {
    status: 132,
    priority: 112,
    due_date: 120,
    assigned_to: 96,
  },
  type: {
    text: 176,
    number: 100,
    select: 164,
    multi_select: 200,
    date: 120,
    checkbox: 64,
    url: 176,
    person: 96,
  },
} as const

export const GRAPH_VIEW = {
  NODE_WIDTH: 240,
  NODE_HEIGHT: 72,
  COLUMN_GAP: 160,
  ROW_GAP: 24,
} as const

export const TIMELINE_VIEW = {
  CELL_WIDTH: 48,
  ROW_HEIGHT: TASK_ROW_HEIGHT,
  HEADER_HEIGHT: 48,
  /** Day column width in read-only Gantt chart */
  DAY_WIDTH: 36,
  /** Default bar span in days when no start_date is provided */
  DEFAULT_SPAN: 7,
  /** Days to show before today */
  DAYS_BEFORE: 14,
  /** Total visible days in the viewport */
  DAYS_TO_SHOW: 120,
  /** Navigation step in days (left/right arrows) */
  NAV_STEP: 30,
  /** Gantt header height including month + day rows */
  GANTT_HEADER_HEIGHT: 52,
  /** Left panel width for task names */
  LEFT_PANEL_WIDTH: 240,
} as const

// =============================================================================
// CALENDAR
// =============================================================================

export const CALENDAR = {
  DAY_CELL_HEIGHT: 120,
  TASK_HEIGHT: 28,
  MAX_VISIBLE_TASKS: 3,
} as const

export const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

// =============================================================================
// ANIMATION DURATIONS (ms)
// =============================================================================

export const ANIMATION = {
  FAST: 150,
  NORMAL: 200,
  SLOW: 300,
  FADE_IN: 500,
} as const

// =============================================================================
// TIME CONSTANTS
// =============================================================================

export const TIME = {
  ONE_SECOND_MS: 1000,
  ONE_MINUTE_MS: 60 * 1000,
  ONE_HOUR_MS: 60 * 60 * 1000,
  ONE_DAY_MS: 24 * 60 * 60 * 1000,
  ONE_WEEK_MS: 7 * 24 * 60 * 60 * 1000,
} as const

// =============================================================================
// PRIORITY COLORS
// =============================================================================

export const PRIORITY_COLORS: Record<string, string> = {
  urgent: 'bg-priority-urgent',
  high: 'bg-priority-high',
  medium: 'bg-priority-medium',
  low: 'bg-priority-low',
} as const

export const PRIORITY_TEXT_COLORS: Record<string, string> = {
  urgent: 'text-priority-urgent',
  high: 'text-priority-high',
  medium: 'text-priority-medium',
  low: 'text-priority-low',
} as const

// =============================================================================
// STATUS CONFIGURATION
// =============================================================================

export const STATUS_ORDER: Record<string, number> = {
  in_progress: 0,
  todo: 1,
  review: 2,
  done: 3,
  cancelled: 4,
} as const

export const PRIORITY_ORDER: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
} as const

// =============================================================================
// ARTIFACT ICONS
// =============================================================================

export const ARTIFACT_ICONS = {
  Spreadsheet: TableIcon,
  Email: MailIcon,
  Checklist: ChecklistIcon,
  Document: DocumentIcon,
  Code: CodeIcon,
  Visual: ImageIcon,
} as const

export type ArtifactIconType = keyof typeof ARTIFACT_ICONS
