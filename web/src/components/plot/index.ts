// =============================================================================
// PLOT COMPONENTS EXPORTS
// =============================================================================

export { ArtifactProgress } from './artifact-progress'
export { GenerationBanner } from './generation-banner'
export { GenerationConfirmDialog } from './generation-confirm-dialog'
export { PostStatusPicker } from './post-status-picker'
export type { PostGenStatus } from './post-status-picker'
export { GenerateArtifactsDialog } from './generate-artifacts-dialog'
export { InsightsPanel } from './insights-panel'
export { PlotHeader } from './plot-header'
export { PlotSettingsDialog } from '@/components/plot-settings'
export { ShareDialog } from './share-dialog'
export { TrashDrawer } from './trash-drawer'
export { CommunicationModal } from './communication-modal'
export { ViewTabs } from './view-tabs'
export {
  ViewToolbar,
  filterTasks,
  sortTasks,
  createDefaultViews,
  DEFAULT_VIEW_CONFIG,
  type FilterState,
  type SortState,
  type PropertiesVisibility,
  type ViewSettings,
  type ViewConfig,
  type View,
  type SavedView, // Legacy alias
} from '@/components/view-toolbar'
