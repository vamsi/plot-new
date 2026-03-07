// =============================================================================
// DATA EXPORTS
// Static content used by UI pages
// =============================================================================

// Quick-start examples
export { EXAMPLES } from './examples'
export type { Example } from './examples'

// Intent categories (6 consolidated)
export { CATEGORIES } from './categories'
export type { IntentCategory } from './categories'

// Configuration (complexity, shape)
export { COMPLEXITY_OPTIONS, SHAPE_OPTIONS } from './config'
export type { Complexity, Shape } from './config'

// Templates
export { TEMPLATE_CATEGORIES, TEMPLATES, getTemplateById } from './templates'
export type { TemplateCategory, Template } from './templates'

// Focused starter motions
export { STARTER_PLAYBOOKS, STARTER_OUTPUT_OPTIONS, getStarterPlaybook, buildStarterPrompt } from './starter-playbooks'
export type { StarterPlaybook, StarterOutputOption } from './starter-playbooks'
