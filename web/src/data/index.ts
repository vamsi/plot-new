// =============================================================================
// DATA EXPORTS
// Centralized export for all demo/mock data
// =============================================================================

// Welcome page
export { EXAMPLES } from './examples'
export type { Example } from './examples'

// Generating page
export { GENERATION_STEPS } from './generation-steps'
export type { GenerationStep } from './generation-steps'

// Plan page
export {
  DEMO_PHASES,
  DEMO_CARDS,
  DEMO_BUDGET_ITEMS,
  DEMO_RISKS,
  DEMO_TOTAL_BUDGET,
  DEMO_PLAN,
  TEAM_MEMBERS,
} from './demo-plan'
export type { Phase, BudgetItem, Risk, TeamMember } from './demo-plan'

// Card detail page
export {
  DEMO_CARD,
  DEMO_THREADS,
  DEMO_MESSAGES,
  DEMO_ARTIFACTS,
} from './demo-card'
export type {
  Label,
  ChecklistItem,
  Dependency,
  CardDetail,
  Thread,
  Message,
  Artifact,
  ArtifactPreview,
} from './demo-card'
