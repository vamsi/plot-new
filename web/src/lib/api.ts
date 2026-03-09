// =============================================================================
// API CLIENT
// Type-safe HTTP client with auth, token refresh, and rate limit handling
// =============================================================================

import { CONFIG } from '@/config'
import type {
  Plot,
  Task,
  Thread,
  Message,
  Artifact,
  PropertyDefinition,
  SelectOption,
  AIGeneratePlotRequest,
  AIUpdatePlotRequest,
  AIUpdatePlotResponse,
  AIGenerateArtifactRequest,
  AIChatRequest,
  AIChatResponse,
  AIPlotChatResponse,
  PlotShare,
  PlotCollaborator,
  SharedPlotWithTasks,
  SharedArtifact,
  BatchArtifactStartResponse,
  BatchArtifactEvent,
  GenerationJob,
  GenerationJobDetail,
  UsageSummary,
  DetailedUsageData,
  ExplorePlot,
  IntegrationInstance,
  IntegrationInstanceCreate,
  IntegrationInstanceUpdate,
  WebhookDelivery,
  TestEventRequest,
  ArtifactListItem,
  TaskListItem,
  McpServer,
  McpServerCreate,
  McpServerUpdate,
  McpTool,
  ProgressReport,
  ResearchResult,
  ReviewResult,
  CommunicationOutput,
  PlotUsageDetail,
  CreditBalance,
  CreditTransactionsResponse,
  CreditEstimate,
  CreditPack,
  TaskComment,
  TimelineResponse,
  ReactionGroup,
  CustomAgent,
  CreateAgentData,
  UpdateAgentData,
  AgentRun,
  CrewMember,
  CrewMemberUpdate,
  AgentInvocation,
  Space,
  SpaceListItem,
  SpaceSection,
  SpacePlotInfo,
  SpaceCollaborator,
  CreateSpaceData,
  UpdateSpaceData,
  PlotRun,
  PlotRunDetail,
  CreateRunOpts,
  RunSSEEvent,
} from '@/types'

// =============================================================================
// ERROR TYPES
// =============================================================================

/**
 * Base error class for API errors.
 * Contains HTTP status code and optional error code for programmatic handling.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public retryAfter?: number
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * Authentication error - thrown when user is not authenticated or token is invalid.
 * The auth store should catch this and redirect to login.
 */
export class AuthError extends ApiError {
  constructor(message: string, status: number = 401) {
    super(message, status, 'AUTH_ERROR')
    this.name = 'AuthError'
  }
}

/**
 * Rate limit error - thrown when API rate limits are exceeded.
 * Contains retryAfter in seconds for implementing backoff.
 */
export class RateLimitError extends ApiError {
  constructor(message: string, retryAfter: number) {
    super(message, 429, 'RATE_LIMIT', retryAfter)
    this.name = 'RateLimitError'
  }
}

/**
 * Validation error - thrown for 400 Bad Request responses.
 * Indicates invalid input data from the client.
 */
export class ValidationError extends ApiError {
  constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR')
    this.name = 'ValidationError'
  }
}

/**
 * Insufficient credits error - thrown when user doesn't have enough credits.
 * Contains the estimated required and available credit amounts.
 */
export class InsufficientCreditsError extends ApiError {
  constructor(
    message: string,
    public available: number,
    public required: number = 0,
  ) {
    super(message, 402, 'INSUFFICIENT_CREDITS')
    this.name = 'InsufficientCreditsError'
  }
}

// =============================================================================
// TYPES
// =============================================================================

export interface UserResponse {
  id: string
  email: string
  username: string | null
  full_name: string | null
  avatar_url: string | null
  is_active: boolean
  is_verified: boolean
  is_onboarded: boolean
  role: string | null
  company: string | null
  company_size?: string | null
  use_case?: string | null
  created_at: string
  updated_at: string
  credit_balance?: number
  plan_tier?: string
}

export interface OnboardingData {
  full_name: string
  role: string
  referral_source?: string
  company?: string
  company_size?: string
  use_case?: string
}

export interface OnboardingResponse {
  user: UserResponse
}

export interface SendCodeResponse {
  message: string
  email: string
  expires_in: number
}

export interface ResolvedInvite {
  plot_name: string
}

export interface VerifyCodeResponse {
  is_new_user: boolean
  resolved_invites: ResolvedInvite[]
}

interface CreatePlotData {
  name: string
  description?: string
  icon?: string
  goal?: string
  intent?: string
  start_date?: string
  end_date?: string
  settings?: Record<string, unknown>
  overview_blob?: Record<string, unknown>
  overview_text?: string
  overview_html?: string
}

interface GeneratePlotData {
  goal: string
}

interface CreateTaskData {
  title: string
  description?: string
  priority?: Task['priority']
  status?: Task['status']
  start_date?: string
  due_date?: string
}

interface UpdateTaskData extends Partial<CreateTaskData> {
  order?: number
  dependency_ids?: string[]
  assigned_to_id?: string | null
  ai_suggestions?: Record<string, unknown>
}

interface CreateThreadData {
  title?: string
}

interface GenerateArtifactData {
  artifact_type: string
  prompt?: string
}

interface CreateArtifactData {
  title: string
  description?: string
  artifact_type: string
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_suggested?: boolean
  metadata?: Record<string, unknown>
}

interface UpdateArtifactData {
  title?: string
  description?: string
  content?: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
}

interface ChatResponse {
  message: Message
  artifacts?: Artifact[]
}

// =============================================================================
// TOKEN MANAGEMENT
// =============================================================================

/**
 * Manages JWT auth via httpOnly cookies.
 * Tokens are stored in httpOnly cookies by the server — JavaScript never touches them.
 * A non-httpOnly indicator cookie lets us check "probably logged in".
 */
class TokenManager {
  /** Cached promise to prevent concurrent refresh requests */
  private refreshPromise: Promise<void> | null = null

  /** Check the non-httpOnly indicator cookie to see if user is probably logged in */
  hasSession(): boolean {
    return document.cookie.split('; ').some(c => c === `${CONFIG.AUTH_INDICATOR_COOKIE}=1`)
  }

  /**
   * Refreshes tokens by calling /auth/refresh.
   * Cookies are sent automatically — no need to pass refresh_token in body.
   * Implements request deduplication - multiple concurrent calls will share one request.
   * @throws {AuthError} If refresh fails
   */
  async refreshTokens(): Promise<void> {
    // Prevent multiple simultaneous refresh requests
    if (this.refreshPromise) {
      return this.refreshPromise
    }

    this.refreshPromise = (async () => {
      try {
        const response = await fetch(`${CONFIG.API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        })

        if (!response.ok) {
          throw new AuthError('Session expired. Please log in again.')
        }
      } finally {
        this.refreshPromise = null
      }
    })()

    return this.refreshPromise
  }
}

const tokenManager = new TokenManager()

// =============================================================================
// API CLIENT CLASS
// =============================================================================

/**
 * Type-safe HTTP client for the Plot API.
 * Handles authentication, automatic token refresh, rate limiting, and error normalization.
 *
 * @example
 * ```typescript
 * const plots = await api.getPlots()
 * const newPlot = await api.createPlot({ name: 'Q1 Campaign' })
 * ```
 */
class ApiClient {
  private baseUrl: string
  private _onAuthError: (() => void) | null = null

  constructor(baseUrl: string = CONFIG.API_BASE_URL) {
    this.baseUrl = baseUrl
  }

  /**
   * Register a callback that fires on any unrecoverable 401 auth failure.
   * Only one listener is supported — subsequent calls overwrite the previous.
   */
  onAuthError(callback: () => void): void {
    this._onAuthError = callback
  }

  private notifyAuthError(): void {
    this._onAuthError?.()
  }

  /** Safely extract a string detail from a parsed JSON error body. */
  private static safeDetail(error: Record<string, unknown>, fallback: string): string {
    if (typeof error?.detail === 'string' && error.detail.trim()) return error.detail
    if (typeof error?.message === 'string' && error.message.trim()) return error.message
    return fallback
  }

  private async parseErrorDetail(response: Response, fallback: string): Promise<string> {
    const contentType = response.headers.get('Content-Type') || ''
    if (contentType.includes('application/json')) {
      const error = await response.json().catch(() => ({ detail: fallback }))
      return ApiClient.safeDetail(error, fallback)
    }
    const text = await response.text().catch(() => '')
    return text || fallback
  }

  /**
   * Core request method with automatic token refresh and error handling.
   *
   * @param endpoint - API endpoint path (e.g., '/auth/login')
   * @param options - Fetch options (method, body, headers)
   * @param retry - Whether to attempt token refresh on 401 (default: true)
   * @returns Parsed JSON response
   * @throws {AuthError} On authentication failure after retry
   * @throws {RateLimitError} On 429 with retry-after header
   * @throws {ValidationError} On 400 bad request
   * @throws {ApiError} On other HTTP errors
   */

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    retry = true
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers as Record<string, string>),
    }

    const response = await fetch(url, { ...options, headers, credentials: 'include' })

    // Handle rate limiting
    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('Retry-After') || '60', 10)
      const detail = await this.parseErrorDetail(response, 'Too many requests')
      throw new RateLimitError(detail, retryAfter)
    }

    // Handle authentication errors
    if (response.status === 401) {
      // Try to refresh token once
      if (retry) {
        try {
          await tokenManager.refreshTokens()
          return this.request<T>(endpoint, options, false)
        } catch {
          this.notifyAuthError()
          throw new AuthError('Session expired. Please log in again.')
        }
      }
      // Retry exhausted — permanent auth failure
      this.notifyAuthError()
      const detail = await this.parseErrorDetail(response, 'Authentication required')
      throw new AuthError(detail)
    }

    // Handle forbidden
    if (response.status === 403) {
      const detail = await this.parseErrorDetail(response, 'Access denied')
      throw new ApiError(detail, 403, 'FORBIDDEN')
    }

    // Handle validation errors
    if (response.status === 400) {
      const detail = await this.parseErrorDetail(response, 'Invalid request')
      throw new ValidationError(detail)
    }

    // Handle insufficient credits
    if (response.status === 402) {
      const body = await response.json().catch(() => ({}))
      const detail = body?.detail || {}
      const available = detail.available ?? 0
      const required = detail.required ?? 0
      throw new InsufficientCreditsError(
        available <= 0
          ? 'You have no credits remaining. Please purchase more to continue.'
          : `Insufficient credits (${available} remaining).`,
        available,
        required,
      )
    }

    // Handle other errors
    if (!response.ok) {
      const detail = await this.parseErrorDetail(response, `HTTP error ${response.status}`)
      throw new ApiError(detail, response.status)
    }

    // Handle no content
    if (response.status === 204) {
      return undefined as T
    }

    return response.json()
  }

  private async requestBlob(
    endpoint: string,
    options: RequestInit = {},
    retry = true
  ): Promise<Blob> {
    const url = `${this.baseUrl}${endpoint}`
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers as Record<string, string>),
    }

    const response = await fetch(url, { ...options, headers, credentials: 'include' })

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('Retry-After') || '60', 10)
      const detail = await this.parseErrorDetail(response, 'Too many requests')
      throw new RateLimitError(detail, retryAfter)
    }

    if (response.status === 401) {
      if (retry) {
        try {
          await tokenManager.refreshTokens()
          return this.requestBlob(endpoint, options, false)
        } catch {
          this.notifyAuthError()
          throw new AuthError('Session expired. Please log in again.')
        }
      }
      this.notifyAuthError()
      const detail = await this.parseErrorDetail(response, 'Authentication required')
      throw new AuthError(detail)
    }

    if (response.status === 403) {
      const detail = await this.parseErrorDetail(response, 'Access denied')
      throw new ApiError(detail, 403, 'FORBIDDEN')
    }

    if (response.status === 400) {
      const detail = await this.parseErrorDetail(response, 'Invalid request')
      throw new ValidationError(detail)
    }

    if (!response.ok) {
      const detail = await this.parseErrorDetail(response, `HTTP error ${response.status}`)
      throw new ApiError(detail, response.status)
    }

    return response.blob()
  }

  /**
   * Authenticated fetch with automatic 401 token refresh + retry.
   * Used by SSE streaming methods that can't go through `this.request()`.
   */
  private async authenticatedFetch(
    url: string,
    options: RequestInit,
    retry = true,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers as Record<string, string>),
    }

    const response = await fetch(url, { ...options, headers, credentials: 'include' })

    if (response.status === 401) {
      if (retry) {
        try {
          await tokenManager.refreshTokens()
          return this.authenticatedFetch(url, options, false)
        } catch {
          this.notifyAuthError()
          throw new AuthError('Session expired. Please log in again.')
        }
      }
      this.notifyAuthError()
      throw new AuthError('Authentication required')
    }

    return response
  }

  // ---------------------------------------------------------------------------
  // Auth (Passwordless)
  // ---------------------------------------------------------------------------

  /**
   * Initiates passwordless authentication by sending a verification code to the email.
   * @param email - User's email address
   * @returns Response containing expiration time for the code
   * @throws {RateLimitError} If too many codes requested
   * @throws {ValidationError} If email format is invalid
   */
  async sendCode(email: string): Promise<SendCodeResponse> {
    return this.request<SendCodeResponse>('/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  }

  /**
   * Verifies the code sent to the user's email and completes authentication.
   * Server sets httpOnly auth cookies — JS never touches the tokens.
   * @param email - User's email address
   * @param code - 6-digit verification code
   * @returns User profile and whether this is a new registration
   * @throws {ValidationError} If code is invalid or expired
   */
  async verifyCode(email: string, code: string): Promise<{ user: UserResponse; isNewUser: boolean; resolvedInvites: ResolvedInvite[] }> {
    // Backend sets httpOnly cookies in the response — browser stores them automatically
    const response = await this.request<VerifyCodeResponse>('/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    })

    // Fetch user profile (cookies are now set)
    const user = await this.getCurrentUser()

    return { user, isNewUser: response.is_new_user, resolvedInvites: response.resolved_invites || [] }
  }

  async logout(): Promise<void> {
    try {
      await this.request('/auth/logout', { method: 'POST' })
    } catch {
      // Ignore — server clears cookies in the response
    }
  }

  async getCurrentUser(): Promise<UserResponse> {
    return this.request<UserResponse>('/users/me')
  }

  async updateProfile(data: { full_name?: string; avatar_url?: string; username?: string }): Promise<UserResponse> {
    return this.request<UserResponse>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async completeOnboarding(data: OnboardingData): Promise<OnboardingResponse> {
    return this.request<OnboardingResponse>('/users/onboarding', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // ---------------------------------------------------------------------------
  // Auth utilities
  // ---------------------------------------------------------------------------

  isAuthenticated(): boolean {
    return tokenManager.hasSession()
  }

  // ---------------------------------------------------------------------------
  // Plots
  // ---------------------------------------------------------------------------

  async getPlots(
    params?: { search?: string; is_template?: boolean; is_favorite?: boolean; lifecycle?: string; limit?: number; offset?: number; cursor?: string }
  ): Promise<{ items: Plot[]; total: number; limit: number; offset: number; next_cursor?: string }> {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.set('search', params.search)
    if (params?.is_template !== undefined) searchParams.set('is_template', String(params.is_template))
    if (params?.is_favorite !== undefined) searchParams.set('is_favorite', String(params.is_favorite))
    if (params?.lifecycle) searchParams.set('lifecycle', params.lifecycle)
    if (params?.limit) searchParams.set('limit', String(params.limit))
    if (params?.offset) searchParams.set('offset', String(params.offset))
    if (params?.cursor) searchParams.set('cursor', params.cursor)

    const query = searchParams.toString()
    return this.request<{ items: Plot[]; total: number; limit: number; offset: number; next_cursor?: string }>(`/plots${query ? `?${query}` : ''}`)
  }

  async createPlot(data: CreatePlotData): Promise<Plot> {
    return this.request<Plot>('/plots', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async generatePlot(data: GeneratePlotData): Promise<Plot> {
    return this.request<Plot>('/plots/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getPlot(plotId: string): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}`)
  }

  async updatePlot(plotId: string, data: Partial<CreatePlotData>): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async getPlotStatus(plotId: string): Promise<{ id: string; status: string; name: string }> {
    return this.request<{ id: string; status: string; name: string }>(`/plots/${plotId}/status`)
  }

  async deletePlot(plotId: string): Promise<void> {
    return this.request<void>(`/plots/${plotId}`, {
      method: 'DELETE',
    })
  }

  async duplicatePlot(plotId: string, newName?: string): Promise<Plot> {
    const params = newName ? `?new_name=${encodeURIComponent(newName)}` : ''
    return this.request<Plot>(`/plots/${plotId}/duplicate${params}`, {
      method: 'POST',
    })
  }

  // ---------------------------------------------------------------------------
  // Plot Lifecycle
  // ---------------------------------------------------------------------------

  async completePlot(plotId: string): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}/complete`, {
      method: 'POST',
    })
  }

  async archivePlot(plotId: string): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}/archive`, {
      method: 'POST',
    })
  }

  async activatePlot(plotId: string): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}/activate`, {
      method: 'POST',
    })
  }

  async toggleFavorite(plotId: string): Promise<Plot> {
    return this.request<Plot>(`/plots/${plotId}/favorite`, {
      method: 'POST',
    })
  }

  async updatePlotViews(plotId: string, views: unknown[]): Promise<{ views: unknown[] }> {
    return this.request<{ views: unknown[] }>(`/plots/${plotId}/views`, {
      method: 'PUT',
      body: JSON.stringify(views),
    })
  }

  /** Fire-and-forget save that survives page unload (refresh/close). */
  flushPlotViews(plotId: string, views: unknown[]): void {
    fetch(`${this.baseUrl}/plots/${plotId}/views`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(views),
      credentials: 'include',
      keepalive: true,
    }).catch(() => {})
  }

  /** Fire-and-forget overview content save that survives page unload. */
  flushOverviewContent(plotId: string, data: { overview_blob?: Record<string, unknown>; overview_text?: string; overview_html?: string }): void {
    fetch(`${this.baseUrl}/plots/${plotId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(data),
      credentials: 'include',
      keepalive: true,
    }).catch(() => {})
  }

  /** Fire-and-forget plot field save that survives page unload. */
  flushPlotUpdate(plotId: string, data: Record<string, unknown>): void {
    fetch(`${this.baseUrl}/plots/${plotId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(data),
      credentials: 'include',
      keepalive: true,
    }).catch(() => {})
  }

  // ---------------------------------------------------------------------------
  // Templates
  // ---------------------------------------------------------------------------

  async saveAsTemplate(plotId: string, templateName?: string): Promise<Plot> {
    const params = templateName ? `?template_name=${encodeURIComponent(templateName)}` : ''
    return this.request<Plot>(`/plots/${plotId}/save-as-template${params}`, {
      method: 'POST',
    })
  }

  async getTemplates(): Promise<{ items: Plot[]; total: number }> {
    return this.request<{ items: Plot[]; total: number }>('/plots/templates')
  }

  async createFromTemplate(templateId: string, newName?: string): Promise<Plot> {
    const params = newName ? `?new_name=${encodeURIComponent(newName)}` : ''
    return this.request<Plot>(`/plots/from-template/${templateId}${params}`, {
      method: 'POST',
    })
  }

  // ---------------------------------------------------------------------------
  // Tasks
  // ---------------------------------------------------------------------------

  async getAllTasks(params?: { status?: string; limit?: number; offset?: number }): Promise<TaskListItem[]> {
    const searchParams = new URLSearchParams()
    if (params?.status) searchParams.set('status', params.status)
    if (params?.limit) searchParams.set('limit', String(params.limit))
    if (params?.offset) searchParams.set('offset', String(params.offset))
    const query = searchParams.toString()
    return this.request<TaskListItem[]>(`/tasks${query ? `?${query}` : ''}`)
  }

  async getTasks(plotId: string): Promise<Task[]> {
    return this.request<Task[]>(`/plots/${plotId}/tasks`)
  }

  async createTask(plotId: string, data: CreateTaskData): Promise<Task> {
    return this.request<Task>(`/plots/${plotId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getTask(taskId: string): Promise<Task> {
    return this.request<Task>(`/tasks/${taskId}`)
  }

  async updateTask(taskId: string, data: UpdateTaskData): Promise<Task> {
    return this.request<Task>(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteTask(taskId: string): Promise<void> {
    return this.request<void>(`/tasks/${taskId}`, {
      method: 'DELETE',
    })
  }

  async addDependency(taskId: string, dependsOnId: string): Promise<Task> {
    return this.request<Task>(`/tasks/${taskId}/dependencies`, {
      method: 'POST',
      body: JSON.stringify({ depends_on_id: dependsOnId }),
    })
  }

  async removeDependency(taskId: string, dependsOnId: string): Promise<void> {
    return this.request<void>(`/tasks/${taskId}/dependencies/${dependsOnId}`, {
      method: 'DELETE',
    })
  }

  async getTrashedTasks(plotId: string): Promise<Task[]> {
    return this.request<Task[]>(`/plots/${plotId}/tasks/trash`)
  }

  async trashTask(taskId: string): Promise<Task> {
    return this.request<Task>(`/tasks/${taskId}/trash`, { method: 'POST' })
  }

  async restoreTask(taskId: string): Promise<Task> {
    return this.request<Task>(`/tasks/${taskId}/restore`, { method: 'POST' })
  }

  // ---------------------------------------------------------------------------
  // Threads
  // ---------------------------------------------------------------------------

  async getThreads(taskId: string): Promise<Thread[]> {
    return this.request<Thread[]>(`/tasks/${taskId}/threads`)
  }

  async createThread(taskId: string, data?: CreateThreadData): Promise<Thread> {
    return this.request<Thread>(`/tasks/${taskId}/threads`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    })
  }

  async getThread(threadId: string): Promise<Thread> {
    return this.request<Thread>(`/threads/${threadId}`)
  }

  async updateThread(threadId: string, data: { title?: string }): Promise<Thread> {
    return this.request<Thread>(`/threads/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteThread(threadId: string): Promise<void> {
    return this.request<void>(`/threads/${threadId}`, {
      method: 'DELETE',
    })
  }

  async getMessages(threadId: string): Promise<Message[]> {
    return this.request<Message[]>(`/threads/${threadId}/messages`)
  }

  async chat(threadId: string, message: string): Promise<ChatResponse> {
    return this.request<ChatResponse>(`/threads/${threadId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    })
  }

  // Plot-level threads
  async getPlotThreads(plotId: string): Promise<Thread[]> {
    return this.request<Thread[]>(`/plots/${plotId}/threads`)
  }

  async createPlotThread(plotId: string, data?: CreateThreadData): Promise<Thread> {
    return this.request<Thread>(`/plots/${plotId}/threads`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    })
  }

  // ---------------------------------------------------------------------------
  // Artifacts
  // ---------------------------------------------------------------------------

  async getAllArtifacts(params?: { limit?: number; offset?: number }): Promise<ArtifactListItem[]> {
    const searchParams = new URLSearchParams()
    if (params?.limit) searchParams.set('limit', String(params.limit))
    if (params?.offset) searchParams.set('offset', String(params.offset))
    const query = searchParams.toString()
    return this.request<ArtifactListItem[]>(`/artifacts${query ? `?${query}` : ''}`)
  }

  async getArtifacts(taskId: string): Promise<Artifact[]> {
    return this.request<Artifact[]>(`/tasks/${taskId}/artifacts`)
  }

  async getPlotArtifacts(plotId: string): Promise<Artifact[]> {
    return this.request<Artifact[]>(`/plots/${plotId}/artifacts`)
  }

  async createArtifact(taskId: string, data: CreateArtifactData): Promise<Artifact> {
    return this.request<Artifact>(`/tasks/${taskId}/artifacts`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async generateArtifact(taskId: string, data: GenerateArtifactData): Promise<Artifact> {
    return this.request<Artifact>(`/tasks/${taskId}/artifacts/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getArtifact(artifactId: string): Promise<Artifact> {
    return this.request<Artifact>(`/artifacts/${artifactId}`)
  }

  async updateArtifact(artifactId: string, data: UpdateArtifactData): Promise<Artifact> {
    return this.request<Artifact>(`/artifacts/${artifactId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    return this.request<void>(`/artifacts/${artifactId}`, {
      method: 'DELETE',
    })
  }

  // ---------------------------------------------------------------------------
  // Comments & Timeline
  // ---------------------------------------------------------------------------

  async getComments(taskId: string, opts?: { author_type?: string; content_type?: string; limit?: number; offset?: number }): Promise<TaskComment[]> {
    const params = new URLSearchParams()
    if (opts?.author_type) params.set('author_type', opts.author_type)
    if (opts?.content_type) params.set('content_type', opts.content_type)
    if (opts?.limit) params.set('limit', String(opts.limit))
    if (opts?.offset) params.set('offset', String(opts.offset))
    const qs = params.toString()
    return this.request<TaskComment[]>(`/tasks/${taskId}/comments${qs ? `?${qs}` : ''}`)
  }

  async createComment(taskId: string, data: {
    body: string
    body_html?: string
    parent_comment_id?: string
    mentioned_user_ids?: string[]
    mentions_agent?: boolean
  }): Promise<TaskComment> {
    return this.request<TaskComment>(`/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateComment(commentId: string, data: {
    body?: string
    body_html?: string
    mentioned_user_ids?: string[]
  }): Promise<TaskComment> {
    return this.request<TaskComment>(`/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteComment(commentId: string): Promise<void> {
    return this.request<void>(`/comments/${commentId}`, {
      method: 'DELETE',
    })
  }

  async toggleReaction(commentId: string, emoji: string): Promise<ReactionGroup[]> {
    return this.request<ReactionGroup[]>(`/comments/${commentId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    })
  }

  async getReactions(commentId: string): Promise<ReactionGroup[]> {
    return this.request<ReactionGroup[]>(`/comments/${commentId}/reactions`)
  }

  async getTaskTimeline(taskId: string, opts?: { filter?: string; limit?: number; cursor?: string }): Promise<TimelineResponse> {
    const params = new URLSearchParams()
    if (opts?.filter) params.set('filter', opts.filter)
    if (opts?.limit) params.set('limit', String(opts.limit))
    if (opts?.cursor) params.set('cursor', opts.cursor)
    const qs = params.toString()
    return this.request<TimelineResponse>(`/tasks/${taskId}/timeline${qs ? `?${qs}` : ''}`)
  }

  // ---------------------------------------------------------------------------
  // Properties
  // ---------------------------------------------------------------------------

  async getProperties(plotId: string): Promise<PropertyDefinition[]> {
    return this.request<PropertyDefinition[]>(`/plots/${plotId}/properties`)
  }

  async createProperty(plotId: string, data: {
    name: string
    slug: string
    property_type: string
    icon?: string
    color?: string
    is_required?: boolean
    order?: number
    config?: Record<string, unknown>
    options?: Array<{ value: string; label: string; color?: string; order?: number }>
  }): Promise<PropertyDefinition> {
    return this.request<PropertyDefinition>(`/plots/${plotId}/properties`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateProperty(propertyId: string, data: {
    name?: string
    slug?: string
    icon?: string
    color?: string
    is_required?: boolean
    order?: number
    config?: Record<string, unknown>
  }): Promise<PropertyDefinition> {
    return this.request<PropertyDefinition>(`/properties/${propertyId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteProperty(propertyId: string): Promise<void> {
    return this.request<void>(`/properties/${propertyId}`, {
      method: 'DELETE',
    })
  }

  async reorderProperties(plotId: string, items: { id: string; order: number }[]): Promise<void> {
    return this.request<void>(`/plots/${plotId}/properties/reorder`, {
      method: 'PUT',
      body: JSON.stringify(items),
    })
  }

  async createOption(propertyId: string, data: {
    value: string
    label: string
    color?: string
    icon?: string
    description?: string
    order?: number
    is_default?: boolean
  }): Promise<SelectOption> {
    return this.request<SelectOption>(`/properties/${propertyId}/options`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateOption(optionId: string, data: {
    value?: string
    label?: string
    color?: string
    icon?: string
    description?: string
    order?: number
    is_default?: boolean
  }): Promise<SelectOption> {
    return this.request<SelectOption>(`/options/${optionId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteOption(optionId: string): Promise<void> {
    return this.request<void>(`/options/${optionId}`, {
      method: 'DELETE',
    })
  }

  async reorderOptions(propertyId: string, items: { id: string; order: number }[]): Promise<void> {
    return this.request<void>(`/properties/${propertyId}/options/reorder`, {
      method: 'PUT',
      body: JSON.stringify(items),
    })
  }

  async setPropertyValue(taskId: string, propertyId: string, data: {
    value_text?: string
    value_number?: number
    value_date?: string
    value_bool?: boolean
    value_option_id?: string
    value_user_id?: string
  }): Promise<unknown> {
    return this.request(`/tasks/${taskId}/properties/${propertyId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async clearPropertyValue(taskId: string, propertyId: string): Promise<void> {
    return this.request<void>(`/tasks/${taskId}/properties/${propertyId}`, {
      method: 'DELETE',
    })
  }

  async setMultiSelectValues(taskId: string, propertyId: string, optionIds: string[]): Promise<unknown> {
    return this.request(`/tasks/${taskId}/properties/${propertyId}/multi`, {
      method: 'PUT',
      body: JSON.stringify({ option_ids: optionIds }),
    })
  }

  async fillPropertyWithAI(
    plotId: string,
    propertyId: string,
    taskIds?: string[]
  ): Promise<{
    created_options?: Array<{ id: string; value: string; label: string; color: string; order: number }> | null
    values: Record<string, Record<string, unknown>>
    total_filled: number
    total_skipped: number
  }> {
    return this.request(`/ai/plots/${plotId}/properties/${propertyId}/fill`, {
      method: 'POST',
      body: JSON.stringify(taskIds ? { task_ids: taskIds } : {}),
    })
  }

  // ---------------------------------------------------------------------------
  // AI
  // ---------------------------------------------------------------------------

  async generatePlotAI(
    data: AIGeneratePlotRequest,
    onEvent?: (event: { type: string; message?: string; data?: unknown }) => void
  ): Promise<{ plot_id: string; title: string } | void> {
    if (data.stream !== false && onEvent) {
      // SSE streaming mode
      const url = `${this.baseUrl}/ai/generate`
      const response = await this.authenticatedFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, stream: true }),
      })

      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: 'AI generation failed' }))
        throw new ApiError(ApiClient.safeDetail(error, 'AI generation failed'), response.status)
      }

      if (!response.body) {
        throw new ApiError('No response body for streaming', 500)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6))
              onEvent(event)
            } catch {
              // Ignore parse errors for partial data
            }
          }
        }
      }

      return
    }

    // Non-streaming mode
    return this.request<{ plot_id: string; title: string }>('/ai/generate', {
      method: 'POST',
      body: JSON.stringify({ ...data, stream: false }),
    })
  }

  async confirmOrganization(
    plotId: string,
    correction?: string
  ): Promise<{ status: string; corrected: boolean }> {
    return this.request<{ status: string; corrected: boolean }>(`/ai/generate/${plotId}/confirm-organization`, {
      method: 'POST',
      body: JSON.stringify({ correction: correction || null }),
    })
  }

  // ---------------------------------------------------------------------------
  // AI Preview (anonymous try-before-signup)
  // ---------------------------------------------------------------------------

  /**
   * Generate a preview plot without authentication (anonymous).
   * Uses fast model + simple complexity. Streams SSE events.
   */
  async generatePreviewPlotAI(
    data: { prompt: string; intent?: string },
    onEvent: (event: { type: string; message?: string; data?: unknown }) => void
  ): Promise<void> {
    const url = `${this.baseUrl}/ai/preview/generate`

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include', // send device cookie
      body: JSON.stringify(data),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Preview generation failed' }))
      if (response.status === 429) {
        throw new RateLimitError(ApiClient.safeDetail(error, 'Preview generation failed'), parseInt(response.headers.get('Retry-After') || '60', 10))
      }
      throw new ApiError(ApiClient.safeDetail(error, 'Preview generation failed'), response.status)
    }

    if (!response.body) {
      throw new ApiError('No response body for streaming', 500)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6))
            onEvent(event)
          } catch {
            // Ignore parse errors for partial data
          }
        }
      }
    }
  }

  /**
   * Confirm or correct organization during preview generation (no auth).
   */
  async confirmPreviewOrganization(
    previewToken: string,
    correction?: string
  ): Promise<{ status: string; corrected: boolean }> {
    const url = `${this.baseUrl}/ai/preview/${previewToken}/confirm-organization`

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correction: correction || null }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Confirm failed' }))
      throw new ApiError(ApiClient.safeDetail(error, 'Confirm failed'), response.status)
    }

    return response.json()
  }

  /**
   * Claim a preview plot after signup (requires auth).
   */
  async claimPreviewPlot(previewToken: string): Promise<{ plot_id: string; title: string }> {
    return this.request<{ plot_id: string; title: string }>(`/ai/preview/${previewToken}/claim`, {
      method: 'POST',
    })
  }

  async updatePlotAI(
    plotId: string,
    data: AIUpdatePlotRequest
  ): Promise<AIUpdatePlotResponse> {
    return this.request<AIUpdatePlotResponse>(`/ai/plots/${plotId}/update`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async generateArtifactAI(
    taskId: string,
    data: AIGenerateArtifactRequest
  ): Promise<Artifact> {
    return this.request<Artifact>(`/ai/tasks/${taskId}/artifact`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async chatAI(
    threadId: string,
    data: AIChatRequest
  ): Promise<AIChatResponse> {
    return this.request<AIChatResponse>(`/ai/threads/${threadId}/chat`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async plotChatAI(
    plotId: string,
    threadId: string,
    message: string,
    groupScope?: string,
  ): Promise<AIPlotChatResponse> {
    const body: Record<string, unknown> = { thread_id: threadId, message }
    if (groupScope) body.group_scope = groupScope
    return this.request<AIPlotChatResponse>(`/ai/plots/${plotId}/chat`, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  /**
   * Stream task-level chat via SSE. Calls onDelta for text chunks and
   * returns the final persisted message from the "done" event.
   */
  async chatAIStream(
    threadId: string,
    data: AIChatRequest,
    onDelta: (text: string) => void,
    onActions?: (actions: Array<{ action: string; [key: string]: unknown }>) => void,
  ): Promise<AIChatResponse> {
    const url = `${this.baseUrl}/ai/threads/${threadId}/chat`
    const response = await this.authenticatedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Chat stream failed' }))
      throw new ApiError(ApiClient.safeDetail(error, 'Chat stream failed'), response.status)
    }
    if (!response.body) throw new ApiError('No response body', 500)

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let result: AIChatResponse | null = null

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      console.log('[chatAIStream] raw chunk:', JSON.stringify(chunk).slice(0, 200))
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        try {
          const event = JSON.parse(line.slice(6))
          console.log('[chatAIStream] event:', event.type, event.type === 'text_delta' ? event.delta?.slice(0, 50) : '')
          if (event.type === 'text_delta') {
            onDelta(event.delta)
          } else if (event.type === 'actions') {
            onActions?.(event.actions)
          } else if (event.type === 'done') {
            result = event.message as AIChatResponse
          } else if (event.type === 'error') {
            throw new ApiError(event.message || 'Stream error', 500)
          }
        } catch (e) {
          console.warn('[chatAIStream] parse error:', e, 'line:', line.slice(0, 100))
          if (e instanceof ApiError) throw e
        }
      }
    }

    console.log('[chatAIStream] stream ended, result:', result ? 'yes' : 'no')
    if (!result) throw new ApiError('Stream ended without done event', 500)
    return result
  }

  /**
   * Stream plot-level chat via SSE. Calls onDelta for text chunks,
   * onIntent for intent classification, and returns the final response.
   */
  async plotChatAIStream(
    plotId: string,
    threadId: string,
    message: string,
    callbacks: {
      onDelta?: (text: string) => void
      onIntent?: (intent: string, confidence: number) => void
      onResponse?: (result: Record<string, unknown>) => void
    },
    groupScope?: string,
  ): Promise<AIPlotChatResponse> {
    const url = `${this.baseUrl}/ai/plots/${plotId}/chat`
    const body: Record<string, unknown> = { thread_id: threadId, message }
    if (groupScope) body.group_scope = groupScope

    const response = await this.authenticatedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Plot chat stream failed' }))
      throw new ApiError(ApiClient.safeDetail(error, 'Plot chat stream failed'), response.status)
    }
    if (!response.body) throw new ApiError('No response body', 500)

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let result: AIPlotChatResponse | null = null

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      console.log('[plotChatAIStream] raw chunk:', JSON.stringify(chunk).slice(0, 200))
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        try {
          const event = JSON.parse(line.slice(6))
          console.log('[plotChatAIStream] event:', event.type, event.type === 'text_delta' ? event.delta?.slice(0, 50) : '')
          if (event.type === 'text_delta') {
            callbacks.onDelta?.(event.delta)
          } else if (event.type === 'intent') {
            callbacks.onIntent?.(event.intent, event.confidence)
          } else if (event.type === 'response') {
            // Non-streamable response (proposal, clarification, skill, etc.)
            callbacks.onResponse?.(event)
          } else if (event.type === 'done') {
            result = {
              message: event.message,
              response_type: event.response_type,
            } as AIPlotChatResponse
          } else if (event.type === 'error') {
            throw new ApiError(event.message || 'Stream error', 500)
          }
        } catch (e) {
          console.warn('[plotChatAIStream] parse error:', e, 'line:', line.slice(0, 100))
          if (e instanceof ApiError) throw e
        }
      }
    }

    console.log('[plotChatAIStream] stream ended, result:', result ? 'yes' : 'no')
    if (!result) throw new ApiError('Stream ended without done event', 500)
    return result
  }

  async applyPlotChanges(
    plotId: string,
    data: { proposal_id: string; accepted_indices?: number[] }
  ): Promise<AIUpdatePlotResponse> {
    return this.request<AIUpdatePlotResponse>(`/ai/plots/${plotId}/apply-changes`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async rejectPlotChanges(
    plotId: string,
    data: { proposal_id: string }
  ): Promise<{ status: string }> {
    return this.request<{ status: string }>(`/ai/plots/${plotId}/reject-changes`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // ---------------------------------------------------------------------------
  // Collaborators
  // ---------------------------------------------------------------------------

  async getCollaborators(plotId: string): Promise<PlotCollaborator[]> {
    return this.request<PlotCollaborator[]>(`/plots/${plotId}/collaborators`)
  }

  async addCollaborator(plotId: string, data: { email: string; role?: string }): Promise<PlotCollaborator> {
    return this.request<PlotCollaborator>(`/plots/${plotId}/collaborators`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateCollaborator(plotId: string, collaboratorId: string, data: { role: string }): Promise<PlotCollaborator> {
    return this.request<PlotCollaborator>(`/plots/${plotId}/collaborators/${collaboratorId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async removeCollaborator(plotId: string, collaboratorId: string): Promise<void> {
    return this.request<void>(`/plots/${plotId}/collaborators/${collaboratorId}`, {
      method: 'DELETE',
    })
  }

  async getSharedPlots(): Promise<{ items: Plot[]; total: number }> {
    return this.request<{ items: Plot[]; total: number }>('/plots/shared')
  }

  // ---------------------------------------------------------------------------
  // Share Management
  // ---------------------------------------------------------------------------

  async createShare(plotId: string, data?: { allowed_views?: string[] }): Promise<PlotShare> {
    return this.request<PlotShare>(`/plots/${plotId}/share`, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  async getShare(plotId: string): Promise<PlotShare | null> {
    return this.request<PlotShare | null>(`/plots/${plotId}/share`)
  }

  async updateShare(plotId: string, data: { allowed_views?: string[]; is_listed?: boolean }): Promise<PlotShare> {
    return this.request<PlotShare>(`/plots/${plotId}/share`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteShare(plotId: string): Promise<void> {
    return this.request<void>(`/plots/${plotId}/share`, {
      method: 'DELETE',
    })
  }

  // ---------------------------------------------------------------------------
  // Public Share (no auth required)
  // ---------------------------------------------------------------------------

  /**
   * Get a shared plot by token (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @returns Shared plot with tasks
   */
  async getSharedPlot(token: string): Promise<SharedPlotWithTasks> {
    return this.request<SharedPlotWithTasks>(`/public/share/${token}`)
  }

  /**
   * Get all artifacts for a shared plot (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @returns List of artifacts
   */
  async getSharedArtifacts(token: string): Promise<SharedArtifact[]> {
    return this.request<SharedArtifact[]>(`/public/share/${token}/artifacts`)
  }


  /**
   * Get artifacts for a specific task in a shared plot (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @param taskId - Task ID
   * @returns List of artifacts for the task
   */
  async getSharedTaskArtifacts(token: string, taskId: string): Promise<SharedArtifact[]> {
    return this.request<SharedArtifact[]>(`/public/share/${token}/tasks/${taskId}/artifacts`)
  }

  /**
   * Fork a shared plot into the authenticated user's account.
   * Creates a full copy with tasks (statuses reset to todo).
   */
  async forkSharedPlot(shareToken: string): Promise<{ plot_id: string }> {
    return this.request<{ plot_id: string }>(`/public/fork/${shareToken}`, {
      method: 'POST',
    })
  }

  /**
   * Get public explore gallery of listed plots. No auth required.
   */
  async getExplorePlots(params?: {
    intent?: string
    search?: string
    limit?: number
    offset?: number
  }): Promise<ExplorePlot[]> {
    const query = new URLSearchParams()
    if (params?.intent) query.set('intent', params.intent)
    if (params?.search) query.set('search', params.search)
    if (params?.limit) query.set('limit', params.limit.toString())
    if (params?.offset) query.set('offset', params.offset.toString())
    const qs = query.toString()
    return this.request<ExplorePlot[]>(`/public/explore${qs ? `?${qs}` : ''}`)
  }

  // ===========================================================================
  // USAGE
  // ===========================================================================

  async getUsage(): Promise<UsageSummary> {
    return this.request<UsageSummary>('/usage')
  }

  async getDetailedUsage(page = 1, perPage = 100): Promise<DetailedUsageData> {
    return this.request<DetailedUsageData>(`/usage/detailed?page=${page}&per_page=${perPage}`)
  }

  async getPlotUsage(plotId: string): Promise<PlotUsageDetail> {
    return this.request<PlotUsageDetail>(`/usage/plot/${plotId}`)
  }

  // ===========================================================================
  // CREDITS
  // ===========================================================================

  async getCredits(): Promise<CreditBalance> {
    return this.request<CreditBalance>('/credits')
  }

  async getCreditTransactions(page = 1): Promise<CreditTransactionsResponse> {
    return this.request<CreditTransactionsResponse>(`/credits/transactions?page=${page}`)
  }

  async estimateCredits(operation: string): Promise<CreditEstimate> {
    return this.request<CreditEstimate>(`/credits/estimate?operation=${operation}`)
  }

  // ===========================================================================
  // BILLING
  // ===========================================================================

  async getBillingPlans(): Promise<{ plans: CreditPack[] }> {
    return this.request<{ plans: CreditPack[] }>('/billing/plans')
  }

  async createCheckoutSession(opts: { packId: string; successUrl: string; cancelUrl: string }): Promise<{ url: string }> {
    return this.request<{ url: string }>('/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ pack_id: opts.packId, success_url: opts.successUrl, cancel_url: opts.cancelUrl }),
    })
  }

  // ===========================================================================
  // GENERATION JOBS
  // ===========================================================================

  async getGenerationJobs(): Promise<GenerationJob[]> {
    return this.request<GenerationJob[]>('/generation-jobs')
  }

  async getGenerationJob(jobId: string): Promise<GenerationJobDetail> {
    return this.request<GenerationJobDetail>(`/generation-jobs/${jobId}`)
  }

  async cancelGenerationJob(jobId: string): Promise<{ status: string }> {
    return this.request<{ status: string }>(`/generation-jobs/${jobId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    })
  }

  async retryGenerationJob(jobId: string): Promise<{ job_id: string; total_artifacts: number; status: string }> {
    return this.request(`/generation-jobs/${jobId}/retry`, {
      method: 'POST',
      body: JSON.stringify({}),
    })
  }

  // GENERATION DEPTH (self-correction)
  // ===========================================================================

  async changeGenerationDepth(
    plotId: string,
    generationDepth: 'plan' | 'curate' | 'produce',
  ): Promise<{ generation_depth: string; hints_added: number; status: string }> {
    return this.request(`/ai/plots/${plotId}/generation-depth`, {
      method: 'POST',
      body: JSON.stringify({ generation_depth: generationDepth }),
    })
  }

  // BATCH ARTIFACT GENERATION
  // ===========================================================================

  async startBatchArtifacts(
    plotId: string,
    options?: { post_generation_status?: string | null },
  ): Promise<BatchArtifactStartResponse> {
    return this.request<BatchArtifactStartResponse>(
      `/ai/plots/${plotId}/generate-artifacts`,
      {
        method: 'POST',
        body: JSON.stringify(options || {}),
      },
    )
  }

  async streamBatchArtifacts(
    plotId: string,
    onEvent: (event: BatchArtifactEvent) => void,
  ): Promise<void> {
    const url = `${this.baseUrl}/ai/plots/${plotId}/generate-artifacts/stream`
    const response = await this.authenticatedFetch(url, { method: 'GET' })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Batch generation stream failed' }))
      throw new ApiError(ApiClient.safeDetail(error, 'Batch generation stream failed'), response.status)
    }

    if (!response.body) {
      throw new ApiError('No response body for streaming', 500)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6)) as BatchArtifactEvent
            onEvent(event)
          } catch {
            // Ignore parse errors for partial data
          }
        }
      }
    }
  }

  // ===========================================================================
  // INTEGRATIONS
  // ===========================================================================

  async getIntegrationInstances(params?: { plot_id?: string; scope?: string }): Promise<IntegrationInstance[]> {
    const query = new URLSearchParams()
    if (params?.plot_id) query.set('plot_id', params.plot_id)
    if (params?.scope) query.set('scope', params.scope)
    const qs = query.toString()
    return this.request<IntegrationInstance[]>(`/integrations/instances${qs ? `?${qs}` : ''}`)
  }

  async installIntegration(data: IntegrationInstanceCreate): Promise<IntegrationInstance> {
    return this.request<IntegrationInstance>('/integrations/instances', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getIntegrationInstance(instanceId: string): Promise<IntegrationInstance> {
    return this.request<IntegrationInstance>(`/integrations/instances/${instanceId}`)
  }

  async updateIntegrationInstance(instanceId: string, data: IntegrationInstanceUpdate): Promise<IntegrationInstance> {
    return this.request<IntegrationInstance>(`/integrations/instances/${instanceId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async uninstallIntegration(instanceId: string): Promise<void> {
    return this.request<void>(`/integrations/instances/${instanceId}`, {
      method: 'DELETE',
    })
  }

  async getDeliveries(instanceId: string, params?: { limit?: number; offset?: number }): Promise<WebhookDelivery[]> {
    const query = new URLSearchParams()
    if (params?.limit) query.set('limit', String(params.limit))
    if (params?.offset) query.set('offset', String(params.offset))
    const qs = query.toString()
    return this.request<WebhookDelivery[]>(`/integrations/instances/${instanceId}/deliveries${qs ? `?${qs}` : ''}`)
  }

  async testIntegration(instanceId: string, data?: TestEventRequest): Promise<WebhookDelivery | { status: string }> {
    return this.request<WebhookDelivery | { status: string }>(`/integrations/instances/${instanceId}/test`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    })
  }

  // ===========================================================================
  // MCP SERVERS
  // ===========================================================================

  async getMcpServers(): Promise<McpServer[]> {
    return this.request<McpServer[]>('/integrations/mcp/servers')
  }

  async addMcpServer(data: McpServerCreate): Promise<McpServer> {
    return this.request<McpServer>('/integrations/mcp/servers', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateMcpServer(instanceId: string, data: McpServerUpdate): Promise<McpServer> {
    return this.request<McpServer>(`/integrations/mcp/servers/${instanceId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async removeMcpServer(instanceId: string): Promise<void> {
    return this.request<void>(`/integrations/mcp/servers/${instanceId}`, {
      method: 'DELETE',
    })
  }

  async testMcpConnection(data: { server_url: string; auth_token?: string; auth_header_name?: string; auth_header_prefix?: string }): Promise<McpTool[]> {
    return this.request<McpTool[]>('/integrations/mcp/servers/test', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // MCP OAuth
  async discoverMcpOAuth(data: { server_url: string }): Promise<{ authorization_endpoint: string; scopes_supported: string[]; requires_registration: boolean }> {
    return this.request('/integrations/mcp/oauth/discover', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async startMcpOAuth(data: { server_url: string; instance_id?: string }): Promise<{ auth_url: string; state: string }> {
    return this.request('/integrations/mcp/oauth/start', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // =========================================================================
  // AI AGENTS
  // =========================================================================

  async getProgressInsights(plotId: string): Promise<ProgressReport> {
    return this.request<ProgressReport>(`/ai/plots/${plotId}/insights`, { method: 'POST' })
  }

  async researchTask(taskId: string): Promise<ResearchResult> {
    return this.request<ResearchResult>(`/ai/tasks/${taskId}/research`, { method: 'POST' })
  }

  async reviewArtifact(artifactId: string): Promise<ReviewResult> {
    return this.request<ReviewResult>(`/ai/artifacts/${artifactId}/review`, { method: 'POST' })
  }

  async generateCommunication(plotId: string, data: { type: string; audience?: string; instructions?: string }): Promise<CommunicationOutput> {
    return this.request<CommunicationOutput>(`/ai/plots/${plotId}/communicate`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // =========================================================================
  // BLOCKS
  // =========================================================================

  async getArtifactTypes(): Promise<ArtifactTypeInfo[]> {
    return this.request<ArtifactTypeInfo[]>('/blocks/artifact-types')
  }

  async getExporters(artifactType?: string): Promise<ExporterInfo[]> {
    const params = artifactType ? `?artifact_type=${encodeURIComponent(artifactType)}` : ''
    return this.request<ExporterInfo[]>(`/blocks/exporters${params}`)
  }

  async exportArtifact(artifactId: string, formatKey: string): Promise<Blob> {
    return this.requestBlob(`/artifacts/${artifactId}/export/${formatKey}`)
  }

  // =========================================================================
  // NOTIFICATIONS
  // =========================================================================

  async getNotifications(opts?: {
    limit?: number
    cursor?: string
    type?: string
    plotId?: string
    archived?: boolean
    unreadOnly?: boolean
  }): Promise<NotificationPageResponse> {
    const params = new URLSearchParams()
    if (opts?.limit) params.set('limit', String(opts.limit))
    if (opts?.cursor) params.set('cursor', opts.cursor)
    if (opts?.type) params.set('type', opts.type)
    if (opts?.plotId) params.set('plot_id', opts.plotId)
    if (opts?.archived) params.set('archived', 'true')
    if (opts?.unreadOnly) params.set('unread_only', 'true')
    const qs = params.toString()
    return this.request<NotificationPageResponse>(`/notifications${qs ? `?${qs}` : ''}`)
  }

  async getUnreadNotificationCount(): Promise<{ unread_count: number }> {
    return this.request<{ unread_count: number }>('/notifications/unread-count')
  }

  async markNotificationRead(notificationId: string): Promise<void> {
    await this.request(`/notifications/${notificationId}/read`, { method: 'POST' })
  }

  async markAllNotificationsRead(): Promise<void> {
    await this.request('/notifications/read-all', { method: 'POST' })
  }

  async archiveNotification(notificationId: string): Promise<void> {
    await this.request(`/notifications/${notificationId}/archive`, { method: 'POST' })
  }

  async archiveAllReadNotifications(): Promise<void> {
    await this.request('/notifications/archive-all-read', { method: 'POST' })
  }

  async deleteNotification(notificationId: string): Promise<void> {
    await this.request(`/notifications/${notificationId}`, { method: 'DELETE' })
  }

  async scanNotifications(): Promise<{ new_notifications: number }> {
    return this.request<{ new_notifications: number }>('/notifications/scan', { method: 'POST' })
  }

  // =========================================================================
  // CUSTOM AGENTS
  // =========================================================================

  async getAgents(params?: { plot_id?: string }): Promise<CustomAgent[]> {
    const query = new URLSearchParams()
    if (params?.plot_id) query.set('plot_id', params.plot_id)
    const qs = query.toString()
    return this.request<CustomAgent[]>(`/agents${qs ? `?${qs}` : ''}`)
  }

  async getAgent(agentId: string): Promise<CustomAgent> {
    return this.request<CustomAgent>(`/agents/${agentId}`)
  }

  async createAgent(data: CreateAgentData): Promise<CustomAgent> {
    return this.request<CustomAgent>('/agents', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateAgent(agentId: string, data: UpdateAgentData): Promise<CustomAgent> {
    return this.request<CustomAgent>(`/agents/${agentId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteAgent(agentId: string): Promise<void> {
    return this.request<void>(`/agents/${agentId}`, { method: 'DELETE' })
  }

  async regenerateAgentWebhook(agentId: string): Promise<{ webhook_url: string; webhook_token: string }> {
    return this.request<{ webhook_url: string; webhook_token: string }>(
      `/agents/${agentId}/regenerate-webhook`,
      { method: 'POST' }
    )
  }

  async testAgent(agentId: string, payload?: Record<string, unknown>): Promise<AgentRun> {
    return this.request<AgentRun>(`/agents/${agentId}/test`, {
      method: 'POST',
      body: JSON.stringify({ payload: payload || {} }),
    })
  }

  async getAgentRuns(agentId: string, params?: { limit?: number; offset?: number }): Promise<AgentRun[]> {
    const query = new URLSearchParams()
    if (params?.limit) query.set('limit', String(params.limit))
    if (params?.offset) query.set('offset', String(params.offset))
    const qs = query.toString()
    return this.request<AgentRun[]>(`/agents/${agentId}/runs${qs ? `?${qs}` : ''}`)
  }

  // ---------------------------------------------------------------------------
  // Crew
  // ---------------------------------------------------------------------------

  async getPlotCrew(plotId: string): Promise<CrewMember[]> {
    return this.request<CrewMember[]>(`/plots/${plotId}/crew`)
  }

  async updateCrewMember(plotId: string, role: string, data: CrewMemberUpdate): Promise<CrewMember> {
    return this.request<CrewMember>(`/plots/${plotId}/crew/${role}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async triggerPlotCrew(plotId: string, task?: string, context?: Record<string, unknown>): Promise<AgentRun> {
    return this.request<AgentRun>(`/plots/${plotId}/crew/trigger`, {
      method: 'POST',
      body: JSON.stringify({
        task: task || 'Review the current state of this plot and take appropriate actions.',
        context: context || {},
      }),
    })
  }

  async triggerCrewMember(plotId: string, role: string, task?: string, context?: Record<string, unknown>): Promise<AgentRun> {
    return this.request<AgentRun>(`/plots/${plotId}/crew/${role}/trigger`, {
      method: 'POST',
      body: JSON.stringify({
        task: task || `Analyze the current state of this plot and take appropriate actions for your role.`,
        context: context || {},
      }),
    })
  }

  async getRunInvocations(agentId: string, runId: string): Promise<AgentInvocation[]> {
    return this.request<AgentInvocation[]>(`/agents/${agentId}/runs/${runId}/invocations`)
  }

  // ===========================================================================
  // SPACES
  // ===========================================================================

  async getSpaces(): Promise<SpaceListItem[]> {
    return this.request<SpaceListItem[]>('/spaces')
  }

  async getSpace(spaceId: string): Promise<Space> {
    return this.request<Space>(`/spaces/${spaceId}`)
  }

  async createSpace(data: CreateSpaceData): Promise<Space> {
    return this.request<Space>('/spaces', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateSpace(spaceId: string, data: UpdateSpaceData): Promise<Space> {
    return this.request<Space>(`/spaces/${spaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteSpace(spaceId: string): Promise<void> {
    await this.request(`/spaces/${spaceId}`, { method: 'DELETE' })
  }

  async toggleSpaceFavorite(spaceId: string): Promise<Space> {
    return this.request<Space>(`/spaces/${spaceId}/favorite`, { method: 'POST' })
  }

  // Sections
  async createSection(spaceId: string, data: { name: string; position?: number }): Promise<SpaceSection> {
    return this.request<SpaceSection>(`/spaces/${spaceId}/sections`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateSection(sectionId: string, data: { name?: string; position?: number }): Promise<SpaceSection> {
    return this.request<SpaceSection>(`/sections/${sectionId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteSection(sectionId: string): Promise<void> {
    await this.request(`/sections/${sectionId}`, { method: 'DELETE' })
  }

  async reorderSections(spaceId: string, sections: Array<{ id: string; position: number }>): Promise<void> {
    await this.request(`/spaces/${spaceId}/sections/reorder`, {
      method: 'POST',
      body: JSON.stringify({ sections }),
    })
  }

  // Plot membership
  async addPlotToSpace(spaceId: string, data: { plot_id: string; section_id?: string; position?: number }): Promise<SpacePlotInfo> {
    return this.request<SpacePlotInfo>(`/spaces/${spaceId}/plots`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async movePlotInSpace(spaceId: string, plotId: string, data: { section_id?: string | null; position?: number }): Promise<SpacePlotInfo> {
    return this.request<SpacePlotInfo>(`/spaces/${spaceId}/plots/${plotId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async removePlotFromSpace(spaceId: string, plotId: string): Promise<void> {
    await this.request(`/spaces/${spaceId}/plots/${plotId}`, { method: 'DELETE' })
  }

  // Space collaborators
  async getSpaceCollaborators(spaceId: string): Promise<SpaceCollaborator[]> {
    return this.request<SpaceCollaborator[]>(`/spaces/${spaceId}/collaborators`)
  }

  async addSpaceCollaborator(spaceId: string, data: { email: string; role?: string }): Promise<SpaceCollaborator> {
    return this.request<SpaceCollaborator>(`/spaces/${spaceId}/collaborators`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateSpaceCollaborator(spaceId: string, collaboratorId: string, data: { role: string }): Promise<SpaceCollaborator> {
    return this.request<SpaceCollaborator>(`/spaces/${spaceId}/collaborators/${collaboratorId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async removeSpaceCollaborator(spaceId: string, collaboratorId: string): Promise<void> {
    await this.request(`/spaces/${spaceId}/collaborators/${collaboratorId}`, { method: 'DELETE' })
  }

  // ===========================================================================
  // AGENTIC RUNS
  // ===========================================================================

  async createRun(plotId: string, opts?: CreateRunOpts): Promise<PlotRunDetail> {
    return this.request<PlotRunDetail>(`/plots/${plotId}/runs`, {
      method: 'POST',
      body: JSON.stringify(opts || {}),
    })
  }

  async listRuns(plotId: string): Promise<PlotRun[]> {
    return this.request<PlotRun[]>(`/plots/${plotId}/runs`)
  }

  async getRun(runId: string): Promise<PlotRunDetail> {
    return this.request<PlotRunDetail>(`/runs/${runId}`)
  }

  async startRun(runId: string): Promise<PlotRun> {
    return this.request<PlotRun>(`/runs/${runId}/start`, { method: 'POST' })
  }

  async cancelRun(runId: string): Promise<PlotRun> {
    return this.request<PlotRun>(`/runs/${runId}/cancel`, { method: 'POST' })
  }

  async resumeRun(runId: string): Promise<PlotRun> {
    return this.request<PlotRun>(`/runs/${runId}/resume`, { method: 'POST' })
  }

  async approveStep(stepId: string): Promise<void> {
    await this.request(`/run-steps/${stepId}/approve`, { method: 'POST' })
  }

  async rejectStep(stepId: string, feedback: string): Promise<void> {
    await this.request(`/run-steps/${stepId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    })
  }

  async retryStep(stepId: string): Promise<void> {
    await this.request(`/run-steps/${stepId}/retry`, { method: 'POST' })
  }

  async approveAllSteps(runId: string): Promise<{ approved_count: number }> {
    return this.request<{ approved_count: number }>(`/runs/${runId}/approve-all`, { method: 'POST' })
  }

  async toggleAutoApprove(runId: string): Promise<PlotRunDetail> {
    return this.request<PlotRunDetail>(`/runs/${runId}/toggle-auto-approve`, { method: 'POST' })
  }

  async streamRun(
    runId: string,
    onEvent: (event: RunSSEEvent) => void,
  ): Promise<void> {
    const url = `${this.baseUrl}/runs/${runId}/stream`
    const response = await this.authenticatedFetch(url, { method: 'GET' })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Run stream failed' }))
      throw new ApiError(ApiClient.safeDetail(error, 'Run stream failed'), response.status)
    }

    if (!response.body) {
      throw new ApiError('No response body for streaming', 500)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6)) as RunSSEEvent
            onEvent(event)
          } catch {
            // Ignore parse errors for partial data
          }
        }
      }
    }
  }
}

// Block types for API responses
export interface ArtifactTypeInfo {
  type_key: string
  label: string
  color: string
  icon: string
  has_schema: boolean
  render_config: unknown[] | null
  is_builtin: boolean
}

export interface ExporterInfo {
  artifact_type: string
  format_key: string
  label: string
  mime_type: string
  extension: string
}

// Notification types
export interface NotificationItem {
  id: string
  plot_id: string
  task_id: string | null
  actor_id: string | null
  actor_name: string | null
  notification_type: string
  title: string
  body: string
  action_label: string | null
  action_url: string | null
  metadata: Record<string, unknown>
  is_read: boolean
  is_archived: boolean
  created_at: string
}

export interface NotificationPageResponse {
  notifications: NotificationItem[]
  unread_count: number
  next_cursor: string | null
}

export const api = new ApiClient()
