// Core types for the application

export type CardStatus = 'todo' | 'in_progress' | 'done' | 'blocked' | 'cancelled'
export type CardPriority = 'critical' | 'high' | 'medium' | 'low'
export type AttachmentType = 'spreadsheet' | 'document' | 'checklist' | 'email' | 'visual' | 'code' | 'custom'
export type MessageRole = 'user' | 'assistant' | 'system'
export type PlanIntent = 'build' | 'launch' | 'campaign' | 'pipeline' | 'roadmap' | 'ops' | 'event' | 'create' | 'learn' | 'personal'

export interface User {
  id: string
  email: string
  username: string
  full_name?: string
  avatar_url?: string
}

export interface Workspace {
  id: string
  name: string
  slug: string
  description?: string
  logo_url?: string
  is_public: boolean
  created_at: string
  updated_at: string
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

export interface Risk {
  level: 'high' | 'medium' | 'low'
  text: string
  phase?: string
}

export type PlanStatus = 'generating' | 'active' | 'failed'
export type PlanLifecycle = 'active' | 'completed' | 'archived'

export interface Plan {
  id: string
  name: string
  slug: string
  description?: string
  goal?: string
  intent?: PlanIntent
  status?: PlanStatus
  lifecycle: PlanLifecycle
  cover_image_url?: string
  icon?: string
  total_budget?: number
  currency: string
  start_date?: string
  end_date?: string
  duration_days?: number
  plan_score?: number
  ai_insights: Record<string, unknown>
  risks: Risk[]
  phases: PhaseConfig[]
  is_public: boolean
  is_template: boolean
  is_favorite: boolean
  tags: string[]
  views?: unknown[]
  overview_blob?: Record<string, unknown>
  overview_text?: string
  overview_html?: string
  settings?: Record<string, unknown>
  total_cards: number
  completed_cards: number
  workspace_id?: string
  forked_from_id?: string
  created_by_id?: string
  created_by_name?: string
  created_by_avatar_url?: string
  collaborator_role?: 'editor' | 'viewer'
  created_at: string
  updated_at: string
}

export interface Card {
  id: string
  title: string
  description?: string
  status: CardStatus
  priority: CardPriority
  phase_id?: string
  order: number
  start_day?: number
  end_day?: number
  due_date?: string
  budget?: number
  actual_cost?: number
  slate?: string
  ai_generated: boolean
  ai_suggestions: Record<string, unknown>
  tags: string[]
  plan_id: string
  assigned_to_id?: string
  parent_card_id?: string
  is_done: boolean
  dependency_ids: string[]
  attachment_count?: number
  created_at: string
  updated_at: string
}

export interface Thread {
  id: string
  title?: string
  is_active: boolean
  is_primary: boolean
  model: string
  card_id?: string
  plan_id?: string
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
  attachment_ids: string[]
  metadata: Record<string, unknown>
  thread_id: string
  user_id?: string
  created_at: string
}

export interface Attachment {
  id: string
  title: string
  description?: string
  attachment_type: AttachmentType
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_generated: boolean
  is_suggested: boolean
  metadata: Record<string, unknown>
  card_id: string
  created_by_id?: string
  generated_by_message_id?: string
  created_at: string
  updated_at: string
}

// =============================================================================
// FRONTEND DISPLAY TYPES
// Derived from API types, used by UI components
// =============================================================================

/** Frontend phase shape (transformed from PhaseConfig by PlanPage) */
export interface Phase {
  id: string
  name: string
  color: string
  weeks: string
  progress: number
}

export interface BudgetItem {
  category: string
  amount: number
  color: string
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

export interface CardDetail {
  id: string
  title: string
  phase_id: string
  phaseName: string
  phaseColor: string
  status: string
  priority: string
  budget: number
  dueDate: string
  estimatedTime: string
  description: string
  labels: Label[]
  checklist: ChecklistItem[]
  dependsOn: Dependency[]
  blocking: Dependency[]
  acceptanceCriteria?: string[]
  attachmentHints?: Array<{ type: string; title: string }>
  role?: string
}

// Layout types for the plan workspace (how data is displayed)
export type LayoutType = 'board' | 'list' | 'calendar' | 'timeline' | 'grid'

// Alias for backward compatibility
export type PlanView = LayoutType

// =============================================================================
// AI TYPES
// =============================================================================

export interface AIGeneratePlanRequest {
  prompt: string
  team_size?: number
  target_date?: string
  budget?: number
  currency?: string
  stream?: boolean
  // Optional pre-selected values to skip Router agent
  complexity?: 'simple' | 'medium' | 'complex' | 'massive'
  intent?: PlanIntent
  card_target?: number
}

export interface AIClassification {
  intent: string
  complexity: string
  title: string
  summary: string
  card_target: number
  group_target: number
  assumptions: string[]
}

export interface AIPhase {
  id: string
  name: string
  slug: string
  color: string
}

export interface AICard {
  title: string
  phase_id: string
  priority: CardPriority
  status: CardStatus
  estimate_hours: number
  tags: string[]
}

export interface AIDependency {
  from_id: string
  to_id: string
}

export interface AIPlanCreated {
  plan_id: string
}

export interface AIGenerationComplete {
  plan_id: string
  title: string
  description?: string
  total_cards: number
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
  | 'plan_created'
  | 'classification'
  | 'heartbeat'
  | 'phases_proposed'
  | 'phases_confirmed'
  | 'phase'
  | 'card'
  | 'card_enriched'
  | 'dependency'
  | 'complete'
  | 'error'

export interface AISSEEvent {
  type: AISSEEventType
  message?: string
  data?: AIPlanCreated | AIClassification | AIPhase | AICard | AIDependency | AIGenerationComplete | AIPhasesProposedData
}

export interface AIUpdatePlanRequest {
  instruction: string
}

export interface CardChange {
  id: string
  title: string
}

export interface AIUpdatePlanResponse {
  change_type: string
  added_count: number
  removed_count: number
  modified_count: number
  preserved_count: number
  added_cards: CardChange[]
  modified_cards: CardChange[]
  removed_cards: CardChange[]
}

export interface AIGenerateAttachmentRequest {
  attachment_type: AttachmentType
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

export interface AIPlanChatResponse {
  message: {
    id: string
    role: 'assistant'
    content: string
    extra_data?: {
      card_changes?: {
        added: CardChange[]
        modified: CardChange[]
        removed: CardChange[]
      }
      change_type?: string
    }
    thread_id: string
    created_at?: string
    thread_title?: string
  }
  update_result: AIUpdatePlanResponse
}

export interface AIProgress {
  status: string
  classification?: AIClassification
  phases: AIPhase[]
  cards: AICard[]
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

export interface PlanCollaborator {
  id: string
  plan_id: string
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

export interface PlanShare {
  id: string
  token: string
  is_active: boolean
  is_listed: boolean
  allowed_views: string[]
  view_count: number
  created_at: string
  updated_at: string
}

/** Lightweight plan data for the public explore gallery */
export interface ExplorePlan {
  id: string
  name: string
  description?: string
  intent?: string
  plan_score?: number
  total_cards: number
  completed_cards: number
  duration_days?: number
  tags: string[]
  cover_image_url?: string
  icon?: string
  created_by_name?: string
  share_token: string
  view_count: number
  created_at: string
}

/** Public plan response with outline data for shared pages */
export interface SharedPlan {
  id: string
  name: string
  slug: string
  description?: string
  cover_image_url?: string
  icon?: string
  total_budget?: number
  currency: string
  start_date?: string
  end_date?: string
  duration_days?: number
  phases: PhaseConfig[]
  is_public: boolean
  total_cards: number
  completed_cards: number
  overview_html?: string
  overview_enabled?: boolean
  created_at: string
  updated_at: string

  // Outline fields
  plan_score?: number
  intent?: string
  tags: string[]
  risks: Risk[]
  ai_insights?: {
    total_cards: number
    total_hours: number
    phases: number
    cards_per_phase: Record<string, number>
  }
  goal?: string
  created_by_name?: string
}

/** Computed per-phase statistics for outline display */
export interface SharedPhaseStats {
  phase_id: string
  total_cards: number
  completed_cards: number
  total_budget?: number
}

/** Public card response - excludes ai_suggestions */
export interface SharedCard {
  id: string
  title: string
  description?: string
  status: CardStatus
  priority: CardPriority
  phase_id?: string
  order: number
  start_day?: number
  end_day?: number
  due_date?: string
  budget?: number
  is_done: boolean
  tags: string[]
  plan_id: string
  parent_card_id?: string
  created_at: string
  updated_at: string
}

/** Public attachment response - excludes created_by_id */
export interface SharedAttachment {
  id: string
  title: string
  description?: string
  attachment_type: AttachmentType
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  card_id: string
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

export interface SharedPlanWithCards {
  plan: SharedPlan
  cards: SharedCard[]
  views: SharedView[]
  phase_stats: SharedPhaseStats[]
}

// =============================================================================
// DASHBOARD TYPES
// =============================================================================

export interface DashboardCard {
  id: string
  title: string
  plan_id: string
  plan_name: string
  due_date?: string
  status: CardStatus
  priority: CardPriority
  phase_name?: string
}

export interface DashboardData {
  overdue: DashboardCard[]
  due_this_week: DashboardCard[]
  in_progress: DashboardCard[]
  recently_completed: DashboardCard[]
  suggested_next: DashboardCard[]
  stats: {
    total_active_cards: number
    completed_today: number
    completed_this_week: number
  }
}

// =============================================================================
// BATCH ATTACHMENT GENERATION
// =============================================================================

export interface BatchAttachmentStartResponse {
  task_id: string
  total: number
  status: 'started' | 'already_running' | 'no_hints'
}

export interface BatchAttachmentEvent {
  type: 'started' | 'progress' | 'attachment_complete' | 'attachment_failed' | 'complete' | 'error'
  data?: {
    current?: number
    total?: number
    total_generated?: number
    total_failed?: number
    card_id?: string
    card_title?: string
    attachment_id?: string
    attachment_title?: string
    attachment_type?: string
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
  by_type: Record<string, { tokens: number; count: number }>
}

export interface UsageByPlan {
  plan_id: string
  plan_name: string
  total_tokens: number
  request_count: number
  last_used: string | null
}

export interface UsageDaily {
  date: string
  tokens: number
  requests: number
}

export interface UsageRecentActivity {
  id: string
  request_type: string
  input_tokens: number
  output_tokens: number
  total_tokens: number
  created_at: string | null
}

export interface DetailedUsageData extends UsageSummary {
  by_plan: UsageByPlan[]
  daily: UsageDaily[]
  recent: UsageRecentActivity[]
}
