// =============================================================================
// BUILT-IN BLOCKS REGISTRATION
// Import this at startup to register all built-in artifact type renderers
// and view components with the block registry.
// =============================================================================

import { blockRegistry } from '@/lib/block-registry'

// ── Artifact Type Renderers ─────────────────────────────────────────────

import { SpreadsheetRenderer } from './spreadsheet-renderer'
import { DocumentRenderer } from './document-renderer'
import { ChecklistRenderer } from './checklist-renderer'
import { EmailRenderer } from './email-renderer'
import { CodeRenderer } from './code-renderer'
import { VisualRenderer } from './visual-renderer'

blockRegistry.registerArtifactType({
  typeKey: 'spreadsheet',
  label: 'Spreadsheet',
  color: '#10B981',
  icon: 'table',
  renderer: SpreadsheetRenderer,
})

blockRegistry.registerArtifactType({
  typeKey: 'document',
  label: 'Document',
  color: '#3B82F6',
  icon: 'file-text',
  renderer: DocumentRenderer,
})

blockRegistry.registerArtifactType({
  typeKey: 'checklist',
  label: 'Checklist',
  color: '#F59E0B',
  icon: 'check-square',
  renderer: ChecklistRenderer,
})

blockRegistry.registerArtifactType({
  typeKey: 'email',
  label: 'Email',
  color: '#8B5CF6',
  icon: 'mail',
  renderer: EmailRenderer,
})

blockRegistry.registerArtifactType({
  typeKey: 'code',
  label: 'Code',
  color: '#6366F1',
  icon: 'code',
  renderer: CodeRenderer,
})

blockRegistry.registerArtifactType({
  typeKey: 'visual',
  label: 'Visual',
  color: '#EC4899',
  icon: 'image',
  renderer: VisualRenderer,
})

// ── Views ───────────────────────────────────────────────────────────────
// Views are registered here so they can be resolved by the block registry.
// This enables future community views (Gantt chart, mind map, etc.)

import { BoardView, ListView, CalendarView, TimelineView, GridView } from '@/components/plot-views'

/* eslint-disable @typescript-eslint/no-explicit-any */
blockRegistry.registerView({
  layoutKey: 'board',
  label: 'Board',
  icon: 'layout-grid',
  component: BoardView as any,
})

blockRegistry.registerView({
  layoutKey: 'list',
  label: 'List',
  icon: 'list',
  component: ListView as any,
})

blockRegistry.registerView({
  layoutKey: 'calendar',
  label: 'Calendar',
  icon: 'calendar',
  component: CalendarView as any,
})

blockRegistry.registerView({
  layoutKey: 'timeline',
  label: 'Timeline',
  icon: 'gantt-chart',
  component: TimelineView as any,
})

blockRegistry.registerView({
  layoutKey: 'grid',
  label: 'Grid',
  icon: 'table-2',
  component: GridView as any,
})
/* eslint-enable @typescript-eslint/no-explicit-any */
