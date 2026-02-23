// Core types for the application
//
// Backend types can be auto-generated from the OpenAPI spec:
//   npm run generate-types
// This produces types/generated.ts for comparison with these manual definitions.

export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'blocked' | 'cancelled'
export type TaskPriority = 'critical' | 'high' | 'medium' | 'low'
export type ArtifactType = 'spreadsheet' | 'document' | 'checklist' | 'email' | 'visual' | 'code' | 'custom'
export type MessageRole = 'user' | 'assistant' | 'system'
export type PlotIntent = 'build' | 'launch' | 'campaign' | 'pipeline' | 'roadmap' | 'ops' | 'event' | 'create' | 'learn' | 'personal'

export interface User {
  id: string
  email: string
  username: string
  full_name?: string
  avatar_url?: string
}

export interface PhaseConfig {
  id: string
  name: string
  slug: string
  color?: string
  order: number
  description?: string
  weeks_label?: string
}

// =============================================================================
// PROPERTY SYSTEM TYPES
// =============================================================================

export type PropertyType = 'select' | 'multi_select' | 'text' | 'number' | 'date' | 'checkbox' | 'url' | 'person'

export interface SelectOption {
  id: string
  property_id: string
  value: string
  label: string
  color?: string
  icon?: string
  description?: string
  order: number
  is_default: boolean
  meta: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface PropertyDefinition {
  id: string
  plot_id: string
  name: string
  slug: string
  property_type: PropertyType
  icon?: string
  color?: string
  is_required: boolean
  is_system: boolean
  system_key?: string
  order: number
  config: Record<string, unknown>
  options: SelectOption[]
  created_at: string
  updated_at: string
}

export interface PropertyValueData {
  /** Canonical display value — use typed fields for logic */
  value: string | number | boolean
  text?: string
  number?: number
  date?: string
  bool?: boolean
  user_id?: string
  /** Single select option */
  option?: {
    id: string
    value: string
    label: string
    color?: string
    icon?: string
  }
  /** Multi-select options (from junction table) */
  options?: {
    id: string
    value: string
    label: string
    color?: string
    icon?: string
  }[]
}

export interface Risk {
  level: 'high' | 'medium' | 'low'
  text: string
  phase?: string
}

export type PlotStatus = 'generating' | 'active' | 'failed'
export type PlotLifecycle = 'active' | 'completed' | 'archived'

export interface Plot {
  id: string
  name: string
  slug: string
  description?: string
  goal?: string
  intent?: PlotIntent
  status?: PlotStatus
  lifecycle: PlotLifecycle
  cover_image_url?: string
  icon?: string
  start_date?: string
  end_date?: string
  duration_days?: number
  plot_score?: number
  ai_insights: Record<string, unknown>
  risks: Risk[]
  phases: PhaseConfig[]
  property_definitions: PropertyDefinition[]
  is_public: boolean
  is_template: boolean
  is_favorite: boolean
  tags: string[]
  views?: unknown[]
  executive_summary?: string
  overview_blob?: Record<string, unknown>
  overview_text?: string
  overview_html?: string
  settings?: Record<string, unknown>
  total_tasks: number
  completed_tasks: number
  forked_from_id?: string
  created_by_id?: string
  created_by_name?: string
  created_by_avatar_url?: string
  collaborator_role?: 'editor' | 'viewer'
  created_at: string
  updated_at: string
}

export interface Task {
  id: string
  title: string
  description?: string
  status: string
  priority: string
  phase_id?: string
  order: number
  due_date?: string
  ai_generated: boolean
  ai_suggestions: Record<string, unknown>
  plot_id: string
  assigned_to_id?: string
  parent_task_id?: string
  is_done: boolean
  trashed_at?: string | null
  dependency_ids: string[]
  artifact_count?: number
  properties: Record<string, PropertyValueData>
  created_at: string
  updated_at: string
}

export interface Thread {
  id: string
  title?: string
  is_active: boolean
  is_primary: boolean
  model: string
  task_id?: string
  plot_id?: string
  created_by_id?: string
  message_count: number
  created_at: string
  updated_at: string
}

export interface Message {
  id: string
  content: string
  role: MessageRole
  model?: string
  tokens_used?: { input: number; output: number }
  artifact_ids: string[]
  metadata: Record<string, unknown>
  thread_id: string
  user_id?: string
  created_at: string
}

export interface Artifact {
  id: string
  title: string
  description?: string
  artifact_type: ArtifactType
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_generated: boolean
  is_suggested: boolean
  metadata: Record<string, unknown>
  task_id: string
  created_by_id?: string
  generated_by_message_id?: string
  created_at: string
  updated_at: string
}

/** Task with plot context for cross-plot listing */
export interface TaskListItem extends Task {
  plot_name: string
}

/** Artifact with plot/task context for cross-plot listing */
export interface ArtifactListItem {
  id: string
  title: string
  description?: string
  artifact_type: ArtifactType
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_generated: boolean
  is_suggested: boolean
  task_id: string
  task_title: string
  plot_id: string
  plot_name: string
  created_at: string
  updated_at: string
}

// =============================================================================
// FRONTEND DISPLAY TYPES
// Derived from API types, used by UI components
// =============================================================================

/** Frontend phase shape (transformed from PhaseConfig by PlotPage) */
export interface Phase {
  id: string
  name: string
  color: string
  weeks: string
  progress: number
}

export interface Label {
  id: string
  name: string
  color: string
}

export interface ChecklistItem {
  id: string
  text: string
  checked: boolean
}

export interface Dependency {
  id: string
  title: string
  done: boolean
}

export interface TaskDetail {
  id: string
  title: string
  phase_id: string
  phaseName: string
  phaseColor: string
  status: string
  priority: string
  dueDate: string
  estimatedTime: string
  description: string
  labels: Label[]
  checklist: ChecklistItem[]
  dependsOn: Dependency[]
  blocking: Dependency[]
  acceptanceCriteria?: string[]
  artifactHints?: Array<{ type: string; title: string }>
  role?: string
}

// Layout types for plot views (how data is displayed)
export type LayoutType = 'board' | 'list' | 'calendar' | 'timeline' | 'grid'

// Alias for backward compatibility
export type PlotView = LayoutType

// =============================================================================
// AI TYPES
// =============================================================================

export interface AIGeneratePlotRequest {
  prompt: string
  team_size?: number
  target_date?: string
  stream?: boolean
  // Optional pre-selected values to skip Router agent
  complexity?: 'simple' | 'medium' | 'complex' | 'massive'
  intent?: PlotIntent
  task_target?: number
}

export interface AIClassification {
  intent: string
  complexity: string
  title: string
  summary: string
  task_target: number
  group_target: number
  assumptions: string[]
}

export interface AIPhase {
  id: string
  name: string
  slug: string
  color: string
}

export interface AITask {
  title: string
  phase_id: string
  priority: string
  status: string
  estimate_hours: number
  tags: string[]
}

export interface AIDependency {
  from_id: string
  to_id: string
}

export interface AIPlotCreated {
  plot_id: string
}

export interface AIGenerationComplete {
  plot_id: string
  title: string
  description?: string
  total_tasks: number
  total_hours: number
  duration_days: number
  start_date?: string
  end_date?: string
  score: number
  groups: string[]
  warnings: string[]
  risks: string[]
}

export interface AIProposedPhase {
  name: string
  slug: string
  color: string
  description: string
}

export interface AIPhasesProposedData {
  phases: AIProposedPhase[]
  classification: {
    title: string
    summary: string
    assumptions: string[]
    output_shape: string
  }
}

export type AISSEEventType =
  | 'status'
  | 'plot_created'
  | 'classification'
  | 'heartbeat'
  | 'phases_proposed'
  | 'phases_confirmed'
  | 'phase'
  | 'task'
  | 'task_enriched'
  | 'dependency'
  | 'complete'
  | 'error'

export interface AISSEEvent {
  type: AISSEEventType
  message?: string
  data?: AIPlotCreated | AIClassification | AIPhase | AITask | AIDependency | AIGenerationComplete | AIPhasesProposedData
}

export interface AIUpdatePlotRequest {
  instruction: string
}

export interface TaskChange {
  id: string
  title: string
}

export interface AIUpdatePlotResponse {
  change_type: string
  added_count: number
  removed_count: number
  modified_count: number
  preserved_count: number
  added_tasks: TaskChange[]
  modified_tasks: TaskChange[]
  removed_tasks: TaskChange[]
}

export interface AIGenerateArtifactRequest {
  artifact_type: ArtifactType
  title: string
}

export interface AIChatRequest {
  message: string
}

export interface AIChatResponse {
  id: string
  role: 'assistant'
  content: string
  model?: string
  created_at?: string
  thread_title?: string
  actions?: Array<{ action: string; [key: string]: unknown }>
}

export interface ProposalData {
  summary: string
  change_type: string
  removed_titles: string[]
  modified_tasks: Array<{
    original_title: string
    title: string
    description: string
    phase_slug: string
    tags: string[]
  }>
  new_tasks: Array<{
    title: string
    description: string
    phase_slug: string
    status: string
    priority: string
    estimate_hours: number
  }>
}

export interface ClarificationData {
  question: string
  options: Array<{ label: string; value: string }>
  context: string
}

export interface AIPlotChatResponse {
  message: {
    id: string
    role: 'assistant'
    content: string
    extra_data?: {
      response_type?: 'read' | 'proposal' | 'clarification'
      proposal_id?: string
      proposal?: ProposalData
      clarification?: ClarificationData
      // Legacy fields for backward compatibility
      task_changes?: {
        added: TaskChange[]
        modified: TaskChange[]
        removed: TaskChange[]
      }
      change_type?: string
      applied?: boolean
      rejected?: boolean
    }
    thread_id: string
    created_at?: string
    thread_title?: string
  }
  response_type: string
}

export interface AIProgress {
  status: string
  classification?: AIClassification
  phases: AIPhase[]
  tasks: AITask[]
  dependencies: AIDependency[]
}

// =============================================================================
// COLLABORATOR TYPES
// =============================================================================

export type CollaboratorRole = 'editor' | 'viewer'

export interface CollaboratorUser {
  id: string
  email: string
  full_name?: string
  avatar_url?: string
}

export interface PlotCollaborator {
  id: string
  plot_id: string
  user_id: string | null
  email: string
  role: CollaboratorRole
  added_by_id?: string
  is_pending: boolean
  user: CollaboratorUser | null
  created_at: string
  updated_at: string
}

// =============================================================================
// SHARE TYPES
// =============================================================================

export interface PlotShare {
  id: string
  token: string
  is_active: boolean
  is_listed: boolean
  allowed_views: string[]
  view_count: number
  created_at: string
  updated_at: string
}

/** Lightweight plot data for the public explore gallery */
export interface ExplorePlot {
  id: string
  name: string
  description?: string
  intent?: string
  plot_score?: number
  total_tasks: number
  completed_tasks: number
  duration_days?: number
  tags: string[]
  cover_image_url?: string
  icon?: string
  created_by_name?: string
  share_token: string
  view_count: number
  created_at: string
}

/** Public plot response with outline data for shared pages */
export interface SharedPlot {
  id: string
  name: string
  slug: string
  description?: string
  cover_image_url?: string
  icon?: string
  start_date?: string
  end_date?: string
  duration_days?: number
  phases: PhaseConfig[]
  property_definitions: PropertyDefinition[]
  is_public: boolean
  total_tasks: number
  completed_tasks: number
  overview_html?: string
  overview_enabled?: boolean
  created_at: string
  updated_at: string

  // Outline fields
  plot_score?: number
  intent?: string
  tags: string[]
  risks: Risk[]
  ai_insights?: {
    total_tasks: number
    total_hours: number
    phases: number
    tasks_per_phase: Record<string, number>
  }
  executive_summary?: string
  goal?: string
  created_by_name?: string
}

/** Computed per-phase statistics for outline display */
export interface SharedPhaseStats {
  phase_id: string
  total_tasks: number
  completed_tasks: number
}

/** Public task response - excludes ai_suggestions */
export interface SharedTask {
  id: string
  title: string
  description?: string
  status: string
  priority: string
  phase_id?: string
  order: number
  due_date?: string
  is_done: boolean
  plot_id: string
  parent_task_id?: string
  created_at: string
  updated_at: string
}

/** Public artifact response - excludes created_by_id */
export interface SharedArtifact {
  id: string
  title: string
  description?: string
  artifact_type: ArtifactType
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  task_id: string
  created_at: string
  updated_at: string
}

export interface SharedView {
  id: string
  name: string
  layout: LayoutType
  config?: {
    searchQuery?: string
    filters?: { status?: string[]; priority?: string[]; phase?: string[] }
    sort?: { field: string; direction: 'asc' | 'desc' }
    settings?: {
      showCompleted?: boolean
      compactMode?: boolean
      groupBy?: string
      properties?: Record<string, boolean>
    }
  }
  isDefault?: boolean
}

export interface SharedPlotWithTasks {
  plot: SharedPlot
  tasks: SharedTask[]
  views: SharedView[]
  phase_stats: SharedPhaseStats[]
}

// =============================================================================
// BATCH ARTIFACT GENERATION
// =============================================================================

export interface BatchArtifactStartResponse {
  task_id: string
  total: number
  status: 'started' | 'already_running' | 'no_hints'
}

export interface BatchArtifactEvent {
  type: 'started' | 'progress' | 'artifact_complete' | 'artifact_failed' | 'complete' | 'error'
  data?: {
    current?: number
    total?: number
    total_generated?: number
    total_failed?: number
    task_id?: string
    task_title?: string
    artifact_id?: string
    artifact_title?: string
    artifact_type?: string
    type_label?: string
    type_color?: string
    error?: string
    message?: string
  }
  message?: string // for error type
}

// =============================================================================
// USAGE TYPES
// =============================================================================

export interface UsageSummary {
  total_input_tokens: number
  total_output_tokens: number
  total_tokens: number
  total_requests: number
  by_type: Record<string, { tokens: number; count: number; cost_cents?: number }>
}

export interface UsageDaily {
  date: string
  tokens: number
  requests: number
  cost_cents?: number
}

export interface UsageRecentActivity {
  id: string
  request_type: string
  input_tokens: number
  output_tokens: number
  total_tokens: number
  cost_cents?: number
  plot_id?: string
  plot_name?: string
  task_id?: string
  task_title?: string
  artifact_id?: string
  created_at: string | null
}

export interface DetailedUsageData extends UsageSummary {
  daily: UsageDaily[]
  recent: UsageRecentActivity[]
  recent_total: number
  recent_page: number
  recent_per_page: number
}

// =============================================================================
// INTEGRATION TYPES
// =============================================================================

export type IntegrationCategory = 'messaging' | 'dev_tools' | 'general'
export type IntegrationAuthType = 'oauth2' | 'api_key' | 'none'
export type DeliveryStatus = 'pending' | 'success' | 'failed' | 'retrying'

export interface ConfigField {
  key: string
  label: string
  type: 'text' | 'number' | 'boolean' | 'select' | 'multi_select' | 'channel_picker' | 'repo_picker'
  required: boolean
  default?: string
  placeholder?: string
  options?: { value: string; label: string }[]
}

export interface TriggerDef {
  event: string
  filter?: Record<string, unknown>
  label: string
}

export interface ActionDef {
  key: string
  label: string
  method: string
  url: string
  headers: Record<string, string>
  body_template?: Record<string, unknown>
  triggers: string[]
  ai_description?: string
  ai_param_schema?: Record<string, unknown>
}

export interface IntegrationManifest {
  version: string
  auth: {
    type: IntegrationAuthType
    authorization_url?: string
    token_url?: string
    client_id?: string
    scopes?: string[]
  }
  config_schema: ConfigField[]
  triggers: TriggerDef[]
  actions: ActionDef[]
  rate_limit_per_minute?: number
  rate_limit_per_hour?: number
}

export interface IntegrationProvider {
  id: string
  slug: string
  name: string
  description?: string
  icon_url?: string
  category: IntegrationCategory
  manifest?: IntegrationManifest
  is_active: boolean
  is_built_in: boolean
  created_at: string
  updated_at: string
}

export interface IntegrationInstance {
  id: string
  provider_id: string
  provider_slug?: string
  provider_name?: string
  user_id: string
  plot_id?: string
  config: Record<string, unknown>
  is_active: boolean
  last_triggered_at?: string
  error_count: number
  last_error?: string
  has_credential: boolean
  credential_auth_type?: string
  created_at: string
  updated_at: string
}

export interface WebhookDelivery {
  id: string
  event_id: string
  instance_id: string
  url: string
  method: string
  request_body?: Record<string, unknown>
  response_status_code?: number
  response_body?: string
  status: DeliveryStatus
  attempt_count: number
  max_attempts: number
  next_retry_at?: string
  duration_ms?: number
  created_at: string
  updated_at: string
}

export interface IntegrationInstanceCreate {
  provider_slug: string
  plot_id?: string
  config?: Record<string, unknown>
  is_active?: boolean
}

export interface IntegrationInstanceUpdate {
  config?: Record<string, unknown>
  is_active?: boolean
}

export interface TestEventRequest {
  event_type?: string
  payload?: Record<string, unknown>
}
