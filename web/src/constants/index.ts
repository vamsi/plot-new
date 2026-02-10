// =============================================================================
// CONSTANTS EXPORTS
// =============================================================================

// Layout definitions (how data is displayed: Board, List, Calendar, etc.)
export { LAYOUTS, LAYOUTS_WITH_DELAY, VIEWS, VIEWS_WITH_DELAY } from './layouts'
export type { LayoutDefinition, ViewDefinition } from './layouts'

export {
  // Panel dimensions
  AGENT_PANEL,
  INSIGHTS_PANEL,
  // Card/Task dimensions
  CARD,
  GRID_VIEW,
  TIMELINE_VIEW,
  // Calendar
  CALENDAR,
  DAYS_SHORT,
  MONTHS,
  // Animation
  ANIMATION,
  // Time
  TIME,
  // Priority/Status
  PRIORITY_COLORS,
  PRIORITY_TEXT_COLORS,
  STATUS_ORDER,
  PRIORITY_ORDER,
  // Attachments
  ATTACHMENT_ICONS,
} from './ui'

export type { AttachmentIconType } from './ui'
