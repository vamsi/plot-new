import type {
  Plot,
  Task,
  Thread,
  Message,
  Artifact,
  PhaseConfig,
  PropertyDefinition,
  PlotCollaborator,
  PlotShare,
} from '@/types'

// =============================================================================
// ID GENERATION
// =============================================================================

let idCounter = 0
function nextId(prefix = 'id'): string {
  return `${prefix}-${++idCounter}`
}

/** Reset the ID counter between tests if needed */
export function resetIdCounter(): void {
  idCounter = 0
}

// =============================================================================
// FACTORY FUNCTIONS
// Type-safe factories with sensible defaults and easy overrides
// =============================================================================

export function createMockPlot(overrides: Partial<Plot> = {}): Plot {
  return {
    id: nextId('plot'),
    name: 'Test Plot',
    slug: 'test-plot',
    description: 'A test plot',
    goal: 'Test goal',
    intent: 'build',
    status: 'active',
    lifecycle: 'active',
    cover_image_url: undefined,
    icon: undefined,
    total_budget: 10000,
    currency: 'USD',
    start_date: '2025-01-01',
    end_date: '2025-03-31',
    duration_days: 90,
    plot_score: 85,
    ai_insights: {},
    risks: [],
    phases: [],
    property_definitions: [],
    is_public: false,
    is_template: false,
    is_favorite: false,
    tags: [],
    views: [],
    settings: {},
    total_tasks: 5,
    completed_tasks: 2,
    created_by_id: 'user-1',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockTask(overrides: Partial<Task> = {}): Task {
  return {
    id: nextId('task'),
    title: 'Test Task',
    description: 'A test task description',
    status: 'todo',
    priority: 'medium',
    phase_id: undefined,
    order: 0,
    start_day: undefined,
    end_day: undefined,
    due_date: undefined,
    budget: undefined,
    actual_cost: undefined,
    slate: undefined,
    ai_generated: false,
    ai_suggestions: {},
    tags: [],
    plot_id: 'plot-1',
    assigned_to_id: undefined,
    parent_task_id: undefined,
    is_done: false,
    trashed_at: null,
    dependency_ids: [],
    artifact_count: 0,
    properties: {},
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockThread(overrides: Partial<Thread> = {}): Thread {
  return {
    id: nextId('thread'),
    title: undefined,
    is_active: true,
    is_primary: false,
    model: 'claude-sonnet',
    task_id: 'task-1',
    plot_id: undefined,
    created_by_id: 'user-1',
    message_count: 0,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: nextId('msg'),
    content: 'Hello, this is a test message',
    role: 'user',
    model: undefined,
    tokens_used: undefined,
    artifact_ids: [],
    metadata: {},
    thread_id: 'thread-1',
    user_id: 'user-1',
    created_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockArtifact(overrides: Partial<Artifact> = {}): Artifact {
  return {
    id: nextId('artifact'),
    title: 'Test Artifact',
    description: 'A test artifact',
    artifact_type: 'document',
    content: { text: 'Test content' },
    preview_content: undefined,
    type_label: 'Document',
    type_color: '#3B82F6',
    icon: 'file-text',
    is_generated: false,
    is_suggested: false,
    metadata: {},
    task_id: 'task-1',
    created_by_id: 'user-1',
    generated_by_message_id: undefined,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockPhase(overrides: Partial<PhaseConfig> = {}): PhaseConfig {
  return {
    id: nextId('phase'),
    name: 'Phase 1',
    slug: 'phase-1',
    color: '#3B82F6',
    order: 0,
    description: 'First phase',
    ...overrides,
  }
}

export function createMockPropertyDefinition(overrides: Partial<PropertyDefinition> = {}): PropertyDefinition {
  return {
    id: nextId('prop'),
    plot_id: 'plot-1',
    name: 'Status',
    slug: 'status',
    property_type: 'select',
    icon: undefined,
    color: undefined,
    is_required: false,
    is_system: false,
    system_key: undefined,
    order: 0,
    config: {},
    options: [],
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockCollaborator(overrides: Partial<PlotCollaborator> = {}): PlotCollaborator {
  return {
    id: nextId('collab'),
    plot_id: 'plot-1',
    user_id: 'user-2',
    email: 'collaborator@example.com',
    role: 'editor',
    added_by_id: 'user-1',
    is_pending: false,
    user: {
      id: 'user-2',
      email: 'collaborator@example.com',
      full_name: 'Collaborator User',
      avatar_url: undefined,
    },
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

export function createMockShare(overrides: Partial<PlotShare> = {}): PlotShare {
  return {
    id: nextId('share'),
    token: 'share-token-abc123',
    is_active: true,
    is_listed: false,
    allowed_views: ['board', 'list'],
    view_count: 0,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}
