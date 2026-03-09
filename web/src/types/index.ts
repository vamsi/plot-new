// Core types for the application
//
// Backend types can be auto-generated from the OpenAPI spec:
//   npm run generate-types
// This produces types/generated.ts for comparison with these manual definitions.

export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done' | 'cancelled'
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low'
export type ArtifactType = 'spreadsheet' | 'document' | 'checklist' | 'email' | 'visual' | 'code' | 'custom' | (string & {})
export type MessageRole = 'user' | 'assistant' | 'system'
export type PlotIntent = 'build' | 'launch' | 'campaign' | 'pipeline' | 'roadmap' | 'ops' | 'event' | 'create' | 'learn' | 'research' | 'travel' | 'personal'

export interface User {
  id: string
  email: string
  username: string
  full_name?: string
  avatar_url?: string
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
  key: string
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
  primary_property_id?: string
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
  priority: string | null
  order: number
  sequence_number: number
  key: string
  start_date?: string
  due_date?: string
  ai_generated: boolean
  ai_suggestions: Record<string, unknown>
  plot_id: string
  assigned_to_id?: string
  parent_task_id?: string
  trashed_at?: string | null
  dependency_ids: string[]
  blocked_by?: DependencyInfo[]
  blocking?: DependencyInfo[]
  artifact_count?: number
  comment_count?: number
  last_ai_message?: string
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

export type GenerationJobStatus = 'pending' | 'running' | 'completed' | 'cancelled' | 'failed'
export type ArtifactGenerationStatus = 'pending' | 'generating' | 'completed' | 'failed' | 'cancelled'

export interface GenerationJob {
  id: string
  plot_id: string
  plot_name?: string
  created_by_id?: string
  status: GenerationJobStatus
  total_artifacts: number
  completed_artifacts: number
  failed_artifacts: number
  cancel_requested: boolean
  created_at: string
  started_at?: string
  finished_at?: string
  error?: string
  state_log?: Array<{ ts: string; to: string; from?: string; reason?: string }>
}

export interface GenerationJobDetail extends GenerationJob {
  artifact_summary: Record<string, number>
}

export interface Artifact {
  id: string
  title: string
  description?: string
  artifact_type: ArtifactType
  artifact_type_key?: string
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_generated: boolean
  is_suggested: boolean
  from_suggestion?: boolean
  suggestion_title?: string
  metadata: Record<string, unknown>
  task_id: string
  created_by_id?: string
  generated_by_message_id?: string
  generation_status?: ArtifactGenerationStatus
  generation_started_at?: string
  generation_error?: string
  generation_error_code?: string
  generation_job_id?: string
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
  artifact_type_key?: string
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_generated: boolean
  is_suggested: boolean
  from_suggestion?: boolean
  suggestion_title?: string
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

export interface DependencyInfo {
  id: string
  task_id: string
  title: string
  status: string
}

export interface TaskDetail {
  id: string
  title: string
  status: string
  priority: string | null
  dueDate: string
  description: string
  labels: Label[]
  checklist: ChecklistItem[]
  dependsOn: Dependency[]
  blocking: Dependency[]
  acceptanceCriteria?: string[]
  artifactHints?: Array<{ type: string; title: string }>
}

// Layout types for plot views (how data is displayed)
export type LayoutType = 'board' | 'list' | 'calendar' | 'timeline' | 'grid' | 'graph'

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
  output_shape?: string
}

export type GenerationDepth = 'plan' | 'curate' | 'produce'

export interface AIClassification {
  intent: string
  complexity: string
  title: string
  summary: string
  task_target: number
  group_target: number
  assumptions: string[]
  generation_depth?: GenerationDepth
}

export interface AIGroupingOption {
  id: string
  label: string
  slug: string
  color: string
  description?: string
}

export interface AITask {
  title: string
  grouping_option_id?: string
  priority: string | null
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

export interface AIOrganizationOption {
  label: string
  color: string
  description: string
}

export interface AIOrganizationProperty {
  property_name: string
  property_slug: string
  description: string
  options: AIOrganizationOption[]
}

export interface AIOrganizationProposed {
  primary: AIOrganizationProperty
  alternatives: AIOrganizationProperty[]
  classification: {
    title: string
    summary: string
    assumptions: string[]
    output_shape: string
  }
}

export interface AIOrganizationConfirmed {
  property_name: string
  property_id?: string
  options: Array<{ id: string; label: string; color: string }>
}

export type AISSEEventType =
  | 'status'
  | 'plot_created'
  | 'classification'
  | 'heartbeat'
  | 'organization_proposed'
  | 'organization_confirmed'
  | 'grouping_option'
  | 'task'
  | 'task_enriched'
  | 'enrich_batch_started'
  | 'enrich_batch_retry'
  | 'dependency'
  | 'complete'
  | 'error'

export interface AISSEEvent {
  type: AISSEEventType
  message?: string
  data?: AIPlotCreated | AIClassification | AIGroupingOption | AITask | AIDependency | AIGenerationComplete | AIOrganizationProposed | AIOrganizationConfirmed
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
  post_generation_status?: 'review' | 'done' | null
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
    grouping_value: string
    tags: string[]
  }>
  new_tasks: Array<{
    title: string
    description: string
    grouping_value: string
    status: string
    priority: string | null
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
      response_type?: 'read' | 'proposal' | 'clarification' | 'skill_result'
      proposal_id?: string
      proposal?: ProposalData
      clarification?: ClarificationData
      skill_result?: {
        skill: 'progress' | 'research' | 'review' | 'communicate'
        task_id?: string
        task_title?: string
        artifact_id?: string
        data: Record<string, unknown>
      }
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
  grouping_options: AIGroupingOption[]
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
  primary_property_id?: string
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
    groups: number
    tasks_per_group: Record<string, number>
  }
  executive_summary?: string
  goal?: string
  created_by_name?: string
}

/** Computed per-group statistics for outline display */
export interface SharedGroupStats {
  group_id: string
  total_tasks: number
  completed_tasks: number
}

/** Public task response - excludes ai_suggestions */
export interface SharedTask {
  id: string
  title: string
  description?: string
  status: string
  priority: string | null
  order: number
  start_date?: string
  due_date?: string
  plot_id: string
  parent_task_id?: string
  last_ai_message?: string
  properties: Record<string, PropertyValueData>
  blocked_by?: DependencyInfo[]
  blocking?: DependencyInfo[]
  created_at: string
  updated_at: string
}

/** Public artifact response - excludes created_by_id */
export interface SharedArtifact {
  id: string
  title: string
  description?: string
  artifact_type: ArtifactType
  artifact_type_key?: string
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
    filters?: { status?: string[]; priority?: string[]; customProperties?: Record<string, string[]> }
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
  group_stats: SharedGroupStats[]
}

// =============================================================================
// BATCH ARTIFACT GENERATION
// =============================================================================

export interface BatchArtifactStartResponse {
  task_id: string
  job_id: string | null
  total: number
  status: 'started' | 'already_running' | 'no_hints'
}

export interface BatchArtifactEvent {
  type: 'started' | 'progress' | 'artifact_complete' | 'artifact_failed' | 'complete' | 'cancelled' | 'task_status_updated' | 'error'
  data?: {
    current?: number
    total?: number
    total_generated?: number
    total_failed?: number
    total_cancelled?: number
    job_id?: string
    task_id?: string
    task_title?: string
    artifact_id?: string
    artifact_title?: string
    artifact_type?: string
    type_label?: string
    type_color?: string
    new_status?: string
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
  by_plot: PlotUsageRow[]
  recent: UsageRecentActivity[]
  recent_total: number
  recent_page: number
  recent_per_page: number
}

export interface PlotUsageRow {
  plot_id: string
  plot_name: string
  input_tokens: number
  output_tokens: number
  total_tokens: number
  cost_cents: number
  request_count: number
  last_used: string | null
}

export interface PlotUsageDetail {
  plot_id: string
  total_tokens: number
  input_tokens: number
  output_tokens: number
  cost_cents: number
  request_count: number
  by_type: Record<string, {
    total_tokens: number
    input_tokens: number
    output_tokens: number
    cost_cents: number
    request_count: number
  }>
}

// =============================================================================
// CREDIT TYPES
// =============================================================================

export interface CreditBalance {
  credit_balance: number
  total_credits_granted: number
  total_credits_consumed: number
  plan_tier: 'free' | 'pro' | 'team'
  monthly_allowance: number
  cycle_credits_used: number
  cycle_reset_at: string | null
}

export interface CreditTransaction {
  id: string
  amount: number
  balance_after: number
  transaction_type: string
  description: string
  vendor?: string
  plot_id?: string
  created_at: string
}

export interface CreditTransactionsResponse {
  transactions: CreditTransaction[]
  total: number
  page: number
  per_page: number
}

export interface CreditEstimate {
  estimated_credits: number
  current_balance: number
  can_proceed: boolean
}

export interface CreditPack {
  id: string
  credits: number
  price_cents: number
  label: string
}

// =============================================================================
// INTEGRATION / WEBHOOK TYPES
// =============================================================================

export type DeliveryStatus = 'pending' | 'success' | 'failed' | 'retrying'

export interface IntegrationInstance {
  id: string
  provider_id: string
  provider_slug?: string
  provider_name?: string
  name?: string
  user_id: string
  plot_id?: string
  config: Record<string, unknown>
  is_active: boolean
  last_triggered_at?: string
  error_count: number
  last_error?: string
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
  name?: string
  config?: Record<string, unknown>
  is_active?: boolean
}

export interface IntegrationInstanceUpdate {
  name?: string
  config?: Record<string, unknown>
  is_active?: boolean
}

export interface TestEventRequest {
  event_type?: string
  payload?: Record<string, unknown>
}

// =============================================================================
// MCP SERVERS
// =============================================================================

export interface McpTool {
  name: string
  server_name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface McpServer {
  id: string
  name?: string
  server_url: string
  provider_slug?: string
  is_active: boolean
  tools: McpTool[]
  error_count: number
  last_error?: string
  auth_type: 'oauth' | 'token' | null
  oauth_connected: boolean
  transport: 'sse' | 'streamable_http'
  created_at: string
  updated_at: string
}

export interface McpServerCreate {
  name: string
  server_url: string
  auth_token?: string
  auth_header_name?: string
  auth_header_prefix?: string
  provider_slug?: string
}

export interface McpServerUpdate {
  name?: string
  server_url?: string
  auth_token?: string
  is_active?: boolean
}

// =============================================================================
// AI AGENT TYPES
// =============================================================================

// Progress Agent
export interface ProgressInsight {
  type: 'overdue' | 'ahead' | 'bottleneck' | 'risk' | 'milestone' | 'suggestion'
  severity: 'info' | 'warning' | 'critical'
  title: string
  detail: string
  affected_tasks: string[]
  suggested_action: string
}

export interface ProgressReport {
  summary: string
  health_score: number
  health_label: 'on_track' | 'at_risk' | 'behind' | 'ahead' | 'completed'
  insights: ProgressInsight[]
  stats: Record<string, number>
}

// Research Agent
export interface ResearchSubtask {
  title: string
  description: string
  estimate_hours: number
  priority: string | null
}

export interface ResearchResult {
  enhanced_description: string
  subtasks: ResearchSubtask[]
  recommendations: string[]
  estimated_total_hours: number
  risks: string[]
  questions: string[]
}

// Review Agent
export interface ReviewIssue {
  type: string
  severity: 'critical' | 'warning' | 'suggestion'
  title: string
  detail: string
  fix_suggestion: string
}

export interface ReviewResult {
  score: number
  verdict: 'approved' | 'needs_revision' | 'major_issues'
  summary: string
  issues: ReviewIssue[]
  strengths: string[]
}

// Communication Agent
export interface CommunicationOutput {
  type: string
  title: string
  content: string
  audience: string
  key_points: string[]
}

// =============================================================================
// COMMENT & TIMELINE TYPES
// =============================================================================

export type AuthorType = 'user' | 'agent' | 'system'
export type CommentContentType = 'text' | 'agent_update' | 'agent_suggestion' | 'agent_summary' | 'agent_blocker' | 'agent_action_result'

export interface ReactionGroup {
  emoji: string
  count: number
  user_ids: string[]
  has_reacted: boolean
}

export interface CommentAuthor {
  id?: string
  email?: string
  full_name?: string
  avatar_url?: string
  author_type: AuthorType
}

export interface TaskComment {
  id: string
  body: string
  body_html?: string
  author_type: AuthorType
  content_type: CommentContentType
  structured_data?: Record<string, unknown>
  mentioned_user_ids: string[]
  mentions_agent: boolean
  parent_comment_id?: string
  deleted_at?: string
  task_id: string
  user_id?: string
  author?: CommentAuthor
  reply_count: number
  replies: TaskComment[]
  reactions: ReactionGroup[]
  created_at: string
  updated_at: string
}

export interface TimelineActivity {
  id: string
  type: 'activity'
  task_id: string
  user_id?: string
  activity_type: string
  description?: string
  old_value?: Record<string, unknown>
  new_value?: Record<string, unknown>
  extra_data: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface TimelineComment {
  id: string
  type: 'comment'
  body: string
  body_html?: string
  author_type: AuthorType
  content_type: CommentContentType
  structured_data?: Record<string, unknown>
  mentioned_user_ids: string[]
  mentions_agent: boolean
  parent_comment_id?: string
  deleted_at?: string
  task_id: string
  user_id?: string
  author?: CommentAuthor
  reply_count: number
  replies: TaskComment[]
  reactions: ReactionGroup[]
  created_at: string
  updated_at: string
}

export type TimelineEntry = TimelineActivity | TimelineComment

// =============================================================================
// CUSTOM AGENTS
// =============================================================================

export type AgentToolKey =
  // Read tools
  | 'get_tasks'
  | 'get_task_detail'
  | 'get_plot_summary'
  // Write tools
  | 'create_task'
  | 'update_task_status'
  | 'update_task_priority'
  | 'update_due_date'
  | 'post_comment'
  | 'update_description'
  | 'assign_task'
  | 'update_task_title'
  | 'add_checklist_item'
  | 'set_start_date'
  // Bulk tools
  | 'bulk_update_status'
  // Memory tools
  | 'recall_memory'
  | 'save_observation'
  // Output tools
  | 'send_notification'
  // Delegation tools
  | 'invoke_agent'
  | 'list_available_agents'
  | 'report_result'

export interface CustomAgent {
  id: string
  name: string
  description?: string
  icon: string
  plot_ids: string[]
  plot_names: string[]
  created_by_id: string
  instructions: string
  model: string | null
  enabled_tools: AgentToolKey[]
  trigger_type: string
  is_enabled: boolean
  webhook_url: string
  webhook_token: string
  run_count: number
  last_run_at?: string
  // Guardrail fields
  max_actions_per_run: number
  max_runs_per_hour: number
  max_tokens_per_run: number
  // Trigger config
  trigger_config: Array<{
    type: string
    events?: string[]
    filters?: Record<string, unknown>
    cron?: string
    timezone?: string
  }>
  // Approval workflow
  requires_approval: string[]
  // Scheduling
  next_scheduled_at?: string
  // Hierarchical agent fields
  role: string
  is_system: boolean
  plot_id: string | null
  can_be_invoked: boolean
  invocable_by: string[]
  agent_description: string | null
  max_depth: number
  created_at: string
  updated_at: string
}

export interface AgentRunStep {
  step: number
  type: 'thinking' | 'tool_call' | 'limit_reached' | 'token_limit_reached' | 'openai_fallback' | 'delegation'
  content?: string
  tool?: string
  args?: Record<string, unknown>
  result_summary?: string
  is_error?: boolean
}

export interface AgentRun {
  id: string
  agent_id: string
  status: 'running' | 'completed' | 'failed'
  trigger_payload?: Record<string, unknown>
  actions_taken: Array<{ action: string; summary: string }>
  run_steps: AgentRunStep[]
  result_summary?: string
  error_message?: string
  tokens_used: number
  started_at: string
  finished_at?: string
  // Hierarchy fields
  root_run_id?: string
  parent_run_id?: string
  invocation_depth: number
  invocation_input?: Record<string, unknown>
  invocation_output?: Record<string, unknown>
  token_budget?: number
  invocations?: AgentInvocation[]
  created_at: string
}

export interface AgentInvocation {
  id: string
  caller_run_id: string
  callee_run_id?: string
  callee_agent_id: string
  task_description: string
  context: Record<string, unknown>
  result?: Record<string, unknown>
  status: 'pending' | 'running' | 'completed' | 'failed' | 'timeout'
  depth: number
  token_budget?: number
  tokens_used: number
  timeout_seconds: number
  completed_at?: string
  created_at: string
  updated_at: string
}

export type CrewRole = 'orchestrator' | 'analyst' | 'operator' | 'creator' | 'communicator'

export interface CrewMember {
  id: string
  name: string
  role: CrewRole
  icon: string
  agent_description: string | null
  is_enabled: boolean
  enabled_tools: AgentToolKey[]
  instructions: string
  max_actions_per_run: number
  max_tokens_per_run: number
  last_run_at: string | null
  run_count: number
  recent_runs: AgentRun[]
  created_at: string
  updated_at: string
}

export interface CrewMemberUpdate {
  name?: string
  icon?: string
  agent_description?: string
  instructions?: string
  enabled_tools?: AgentToolKey[]
  max_actions_per_run?: number
  max_tokens_per_run?: number
  is_enabled?: boolean
}

export interface CreateAgentData {
  name: string
  description?: string
  icon?: string
  plot_ids?: string[]
}

export interface UpdateAgentData {
  name?: string
  description?: string
  icon?: string
  instructions?: string
  model?: string | null
  enabled_tools?: AgentToolKey[]
  is_enabled?: boolean
  plot_ids?: string[]
  max_actions_per_run?: number
  max_runs_per_hour?: number
  max_tokens_per_run?: number
  trigger_config?: Array<{ type: string; events?: string[]; filters?: Record<string, unknown>; cron?: string; timezone?: string }>
  requires_approval?: string[]
  role?: string
  can_be_invoked?: boolean
  invocable_by?: string[]
  agent_description?: string
  max_depth?: number
}

export interface TimelineResponse {
  entries: TimelineEntry[]
  has_more: boolean
  next_cursor?: string
}

// =============================================================================
// SPACE TYPES
// =============================================================================

export interface SpacePlotInfo {
  id: string
  plot_id: string
  section_id: string | null
  position: number
  name: string
  slug: string
  key: string
  description?: string
  icon?: string
  total_tasks: number
  completed_tasks: number
  created_at: string
  updated_at: string
}

export interface SpaceSection {
  id: string
  name: string
  position: number
  space_id: string
  plots: SpacePlotInfo[]
  created_at: string
  updated_at: string
}

export interface Space {
  id: string
  name: string
  slug: string
  description?: string
  icon?: string
  cover_image_url?: string
  is_favorite: boolean
  settings?: Record<string, unknown>
  created_by_id: string
  created_by_name?: string
  created_by_avatar_url?: string
  sections: SpaceSection[]
  unsectioned_plots: SpacePlotInfo[]
  collaborator_count: number
  plot_count: number
  created_at: string
  updated_at: string
}

export interface SpaceListItem {
  id: string
  name: string
  slug: string
  description?: string
  icon?: string
  cover_image_url?: string
  is_favorite: boolean
  created_by_id: string
  plot_count: number
  collaborator_count: number
  created_at: string
  updated_at: string
}

export interface SpaceCollaborator {
  id: string
  space_id: string
  user_id: string | null
  email: string
  role: CollaboratorRole
  added_by_id?: string
  is_pending: boolean
  user: CollaboratorUser | null
  created_at: string
  updated_at: string
}

export interface CreateSpaceData {
  name: string
  description?: string
  icon?: string
}

export interface UpdateSpaceData {
  name?: string
  description?: string
  icon?: string
  cover_image_url?: string
  settings?: Record<string, unknown>
}

// =============================================================================
// AGENTIC RUNS
// =============================================================================

export interface PlotRun {
  id: string
  plot_id: string
  status: string
  total_steps: number
  completed_steps: number
  failed_steps: number
  max_concurrency: number
  auto_approve: boolean
  cancel_requested: boolean
  started_at?: string
  finished_at?: string
  error?: string
  created_at: string
  updated_at: string
}

export interface RunStep {
  id: string
  run_id: string
  task_id: string
  artifact_type: string
  artifact_title: string
  agent_role?: string
  status: string
  depends_on_step_ids: string[]
  artifact_id?: string
  review_status?: string
  review_feedback?: string
  attempt_number: number
  max_attempts: number
  error?: string
  error_code?: string
  started_at?: string
  finished_at?: string
  context_snapshot_length: number
  created_at: string
  updated_at: string
}

export interface PlotRunDetail extends PlotRun {
  steps: RunStep[]
  run_plan?: Record<string, unknown>
}

export interface CreateRunOpts {
  task_ids?: string[]
  max_concurrency?: number
  auto_approve?: boolean
}

export type RunSSEEventType =
  | 'run_started'
  | 'run_completed'
  | 'run_cancelled'
  | 'run_paused'
  | 'step_started'
  | 'step_completed'
  | 'step_failed'
  | 'error'

export interface RunSSEEvent {
  type: RunSSEEventType
  data: Record<string, unknown>
}
