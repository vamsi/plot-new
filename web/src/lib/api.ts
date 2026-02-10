// =============================================================================
// API CLIENT
// Type-safe HTTP client with auth, token refresh, and rate limit handling
// =============================================================================

import { CONFIG } from '@/config'
import type {
  Plan,
  Card,
  Thread,
  Message,
  Attachment,
  AIGeneratePlanRequest,
  AIUpdatePlanRequest,
  AIUpdatePlanResponse,
  AIGenerateAttachmentRequest,
  AIChatRequest,
  AIChatResponse,
  AIPlanChatResponse,
  PlanShare,
  SharedPlanWithCards,
  SharedAttachment,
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

// =============================================================================
// TYPES
// =============================================================================

export interface AuthTokens {
  access_token: string
  refresh_token: string
  token_type: string
}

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
  created_at: string
  updated_at: string
}

export interface OnboardingData {
  full_name: string
  role: string
  referral_source?: string
  company?: string
  company_size?: string
  use_case?: string
  workspace_name: string
}

export interface WorkspaceResponse {
  id: string
  name: string
  slug: string
  description: string | null
  logo_url: string | null
  is_public: boolean
  settings: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface OnboardingResponse {
  user: UserResponse
  workspace: WorkspaceResponse
}

export interface SendCodeResponse {
  message: string
  email: string
  expires_in: number
}

export interface VerifyCodeResponse {
  access_token: string
  refresh_token: string
  token_type: string
  is_new_user: boolean
}

interface CreatePlanData {
  name: string
  description?: string
  goal?: string
  intent?: string
  total_budget?: number
  currency?: string
  start_date?: string
  end_date?: string
}

interface GeneratePlanData {
  goal: string
  budget?: number
}

interface CreateCardData {
  title: string
  description?: string
  phase_id?: string
  priority?: Card['priority']
  status?: Card['status']
  due_date?: string
  budget?: number
}

interface UpdateCardData extends Partial<CreateCardData> {
  order?: number
  dependency_ids?: string[]
  slate?: string
  is_done?: boolean
}

interface CreateThreadData {
  title?: string
}

interface GenerateAttachmentData {
  attachment_type: string
  prompt?: string
}

interface CreateAttachmentData {
  title: string
  description?: string
  attachment_type: string
  content: Record<string, unknown>
  preview_content?: Record<string, unknown>
  type_label?: string
  type_color?: string
  icon?: string
  is_suggested?: boolean
  metadata?: Record<string, unknown>
}

interface UpdateAttachmentData {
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
  attachments?: Attachment[]
}

// =============================================================================
// TOKEN MANAGEMENT
// =============================================================================

/**
 * Manages JWT token storage and refresh operations.
 * Uses localStorage for persistence and implements automatic token deduplication.
 */
class TokenManager {
  /** Cached promise to prevent concurrent refresh requests */
  private refreshPromise: Promise<AuthTokens> | null = null

  /** Retrieves the current access token from localStorage */
  getAccessToken(): string | null {
    return localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)
  }

  /** Retrieves the current refresh token from localStorage */
  getRefreshToken(): string | null {
    return localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)
  }

  /** Stores both access and refresh tokens in localStorage */
  setTokens(tokens: AuthTokens): void {
    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, tokens.access_token)
    localStorage.setItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN, tokens.refresh_token)
  }

  /** Removes all tokens from localStorage (used during logout) */
  clearTokens(): void {
    localStorage.removeItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)
    localStorage.removeItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)
  }

  /**
   * Refreshes the access token using the refresh token.
   * Implements request deduplication - multiple concurrent calls will share one request.
   * @throws {AuthError} If refresh token is missing or refresh fails
   */
  async refreshTokens(): Promise<AuthTokens> {
    // Prevent multiple simultaneous refresh requests
    if (this.refreshPromise) {
      return this.refreshPromise
    }

    const refreshToken = this.getRefreshToken()
    if (!refreshToken) {
      throw new AuthError('No refresh token available')
    }

    this.refreshPromise = (async () => {
      try {
        const response = await fetch(`${CONFIG.API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        })

        if (!response.ok) {
          this.clearTokens()
          throw new AuthError('Session expired. Please log in again.')
        }

        const tokens: AuthTokens = await response.json()
        this.setTokens(tokens)
        return tokens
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
 * Type-safe HTTP client for the Plane API.
 * Handles authentication, automatic token refresh, rate limiting, and error normalization.
 *
 * @example
 * ```typescript
 * const plans = await api.getPlans('my-workspace')
 * const newPlan = await api.createPlan('my-workspace', { name: 'Q1 Campaign' })
 * ```
 */
class ApiClient {
  private baseUrl: string

  constructor(baseUrl: string = CONFIG.API_BASE_URL) {
    this.baseUrl = baseUrl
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
      ...(options.headers as Record<string, string>),
    }

    const token = tokenManager.getAccessToken()
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const response = await fetch(url, { ...options, headers })

    // Handle rate limiting
    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('Retry-After') || '60', 10)
      const error = await response.json().catch(() => ({ detail: 'Too many requests' }))
      throw new RateLimitError(error.detail, retryAfter)
    }

    // Handle authentication errors
    if (response.status === 401) {
      // Try to refresh token once
      if (retry && tokenManager.getRefreshToken()) {
        try {
          await tokenManager.refreshTokens()
          return this.request<T>(endpoint, options, false)
        } catch {
          // Refresh failed, clear auth state
          tokenManager.clearTokens()
          throw new AuthError('Session expired. Please log in again.')
        }
      }
      const error = await response.json().catch(() => ({ detail: 'Authentication required' }))
      throw new AuthError(error.detail)
    }

    // Handle forbidden
    if (response.status === 403) {
      const error = await response.json().catch(() => ({ detail: 'Access denied' }))
      throw new ApiError(error.detail, 403, 'FORBIDDEN')
    }

    // Handle validation errors
    if (response.status === 400) {
      const error = await response.json().catch(() => ({ detail: 'Invalid request' }))
      throw new ValidationError(error.detail)
    }

    // Handle other errors
    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: `HTTP error ${response.status}` }))
      throw new ApiError(error.detail, response.status)
    }

    // Handle no content
    if (response.status === 204) {
      return undefined as T
    }

    return response.json()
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
   * Automatically stores tokens and fetches user profile on success.
   * @param email - User's email address
   * @param code - 6-digit verification code
   * @returns User profile and whether this is a new registration
   * @throws {ValidationError} If code is invalid or expired
   */
  async verifyCode(email: string, code: string): Promise<{ user: UserResponse; isNewUser: boolean }> {
    const response = await this.request<VerifyCodeResponse>('/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    })

    // Store tokens
    tokenManager.setTokens({
      access_token: response.access_token,
      refresh_token: response.refresh_token,
      token_type: response.token_type,
    })

    // Fetch user profile
    const user = await this.getCurrentUser()

    return { user, isNewUser: response.is_new_user }
  }

  async logout(): Promise<void> {
    try {
      await this.request('/auth/logout', { method: 'POST' })
    } finally {
      tokenManager.clearTokens()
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
  // Token utilities (exposed for store integration)
  // ---------------------------------------------------------------------------

  getTokenManager() {
    return tokenManager
  }

  isAuthenticated(): boolean {
    return !!tokenManager.getAccessToken()
  }

  // ---------------------------------------------------------------------------
  // Workspaces
  // ---------------------------------------------------------------------------

  async getWorkspaces(): Promise<WorkspaceResponse[]> {
    return this.request<WorkspaceResponse[]>('/workspaces')
  }

  async createWorkspace(data: { name: string; slug?: string; description?: string }): Promise<WorkspaceResponse> {
    return this.request<WorkspaceResponse>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getWorkspace(slug: string): Promise<WorkspaceResponse> {
    return this.request<WorkspaceResponse>(`/workspaces/${slug}`)
  }

  // ---------------------------------------------------------------------------
  // Plans (workspace-scoped)
  // ---------------------------------------------------------------------------

  async getPlans(
    workspaceSlug: string,
    params?: { search?: string; is_template?: boolean; is_favorite?: boolean; lifecycle?: string; limit?: number; offset?: number }
  ): Promise<{ items: Plan[]; total: number; limit: number; offset: number }> {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.set('search', params.search)
    if (params?.is_template !== undefined) searchParams.set('is_template', String(params.is_template))
    if (params?.is_favorite !== undefined) searchParams.set('is_favorite', String(params.is_favorite))
    if (params?.lifecycle) searchParams.set('lifecycle', params.lifecycle)
    if (params?.limit) searchParams.set('limit', String(params.limit))
    if (params?.offset) searchParams.set('offset', String(params.offset))

    const query = searchParams.toString()
    return this.request<{ items: Plan[]; total: number; limit: number; offset: number }>(`/workspaces/${workspaceSlug}/plans${query ? `?${query}` : ''}`)
  }

  async createPlan(workspaceSlug: string, data: CreatePlanData): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  /**
   * Generates a plan using AI based on the provided goal.
   * Creates cards and phases automatically based on the goal description.
   * @param workspaceSlug - Workspace identifier
   * @param data - Goal description and optional budget
   * @returns Generated plan with cards and phases
   */
  async generatePlan(workspaceSlug: string, data: GeneratePlanData): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getPlan(workspaceSlug: string, planId: string): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}`)
  }

  async updatePlan(workspaceSlug: string, planId: string, data: Partial<CreatePlanData>): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async getPlanStatus(workspaceSlug: string, planId: string): Promise<{ id: string; status: string; name: string }> {
    return this.request<{ id: string; status: string; name: string }>(`/workspaces/${workspaceSlug}/plans/${planId}/status`)
  }

  async deletePlan(workspaceSlug: string, planId: string): Promise<void> {
    return this.request<void>(`/workspaces/${workspaceSlug}/plans/${planId}`, {
      method: 'DELETE',
    })
  }

  async duplicatePlan(workspaceSlug: string, planId: string, newName?: string): Promise<Plan> {
    const params = newName ? `?new_name=${encodeURIComponent(newName)}` : ''
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}/duplicate${params}`, {
      method: 'POST',
    })
  }

  // ---------------------------------------------------------------------------
  // Plan Lifecycle (workspace-scoped)
  // ---------------------------------------------------------------------------

  async completePlan(workspaceSlug: string, planId: string): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}/complete`, {
      method: 'POST',
    })
  }

  async archivePlan(workspaceSlug: string, planId: string): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}/archive`, {
      method: 'POST',
    })
  }

  async activatePlan(workspaceSlug: string, planId: string): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}/activate`, {
      method: 'POST',
    })
  }

  async toggleFavorite(workspaceSlug: string, planId: string): Promise<Plan> {
    return this.request<Plan>(`/workspaces/${workspaceSlug}/plans/${planId}/favorite`, {
      method: 'POST',
    })
  }

  // ---------------------------------------------------------------------------
  // Cards (workspace-scoped)
  // List/Create: /workspaces/{slug}/plans/{planId}/cards
  // Get/Update/Delete: /workspaces/{slug}/cards/{cardId}
  // ---------------------------------------------------------------------------

  async getCards(workspaceSlug: string, planId: string): Promise<Card[]> {
    return this.request<Card[]>(`/workspaces/${workspaceSlug}/plans/${planId}/cards`)
  }

  async createCard(workspaceSlug: string, planId: string, data: CreateCardData): Promise<Card> {
    return this.request<Card>(`/workspaces/${workspaceSlug}/plans/${planId}/cards`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getCard(workspaceSlug: string, cardId: string): Promise<Card> {
    return this.request<Card>(`/workspaces/${workspaceSlug}/cards/${cardId}`)
  }

  async updateCard(workspaceSlug: string, cardId: string, data: UpdateCardData): Promise<Card> {
    return this.request<Card>(`/workspaces/${workspaceSlug}/cards/${cardId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteCard(workspaceSlug: string, cardId: string): Promise<void> {
    return this.request<void>(`/workspaces/${workspaceSlug}/cards/${cardId}`, {
      method: 'DELETE',
    })
  }

  // ---------------------------------------------------------------------------
  // Threads (workspace-scoped)
  // List/Create: /workspaces/{slug}/cards/{cardId}/threads
  // Get/Update/Delete/Messages/Chat: /workspaces/{slug}/threads/{threadId}
  // ---------------------------------------------------------------------------

  async getThreads(workspaceSlug: string, cardId: string): Promise<Thread[]> {
    return this.request<Thread[]>(`/workspaces/${workspaceSlug}/cards/${cardId}/threads`)
  }

  async createThread(workspaceSlug: string, cardId: string, data?: CreateThreadData): Promise<Thread> {
    return this.request<Thread>(`/workspaces/${workspaceSlug}/cards/${cardId}/threads`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    })
  }

  async getThread(workspaceSlug: string, threadId: string): Promise<Thread> {
    return this.request<Thread>(`/workspaces/${workspaceSlug}/threads/${threadId}`)
  }

  async updateThread(workspaceSlug: string, threadId: string, data: { title?: string }): Promise<Thread> {
    return this.request<Thread>(`/workspaces/${workspaceSlug}/threads/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteThread(workspaceSlug: string, threadId: string): Promise<void> {
    return this.request<void>(`/workspaces/${workspaceSlug}/threads/${threadId}`, {
      method: 'DELETE',
    })
  }

  async getMessages(workspaceSlug: string, threadId: string): Promise<Message[]> {
    return this.request<Message[]>(`/workspaces/${workspaceSlug}/threads/${threadId}/messages`)
  }

  async chat(workspaceSlug: string, threadId: string, message: string): Promise<ChatResponse> {
    return this.request<ChatResponse>(`/workspaces/${workspaceSlug}/threads/${threadId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    })
  }

  // Plan-level threads
  async getPlanThreads(workspaceSlug: string, planId: string): Promise<Thread[]> {
    return this.request<Thread[]>(`/workspaces/${workspaceSlug}/plans/${planId}/threads`)
  }

  async createPlanThread(workspaceSlug: string, planId: string, data?: CreateThreadData): Promise<Thread> {
    return this.request<Thread>(`/workspaces/${workspaceSlug}/plans/${planId}/threads`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    })
  }

  // ---------------------------------------------------------------------------
  // Attachments (workspace-scoped)
  // List/Create: /workspaces/{slug}/cards/{cardId}/attachments
  // Get/Update/Delete: /workspaces/{slug}/attachments/{attachmentId}
  // ---------------------------------------------------------------------------

  async getAttachments(workspaceSlug: string, cardId: string): Promise<Attachment[]> {
    return this.request<Attachment[]>(`/workspaces/${workspaceSlug}/cards/${cardId}/attachments`)
  }

  async createAttachment(workspaceSlug: string, cardId: string, data: CreateAttachmentData): Promise<Attachment> {
    return this.request<Attachment>(`/workspaces/${workspaceSlug}/cards/${cardId}/attachments`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async generateAttachment(workspaceSlug: string, cardId: string, data: GenerateAttachmentData): Promise<Attachment> {
    return this.request<Attachment>(`/workspaces/${workspaceSlug}/cards/${cardId}/attachments/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getAttachment(workspaceSlug: string, attachmentId: string): Promise<Attachment> {
    return this.request<Attachment>(`/workspaces/${workspaceSlug}/attachments/${attachmentId}`)
  }

  async updateAttachment(workspaceSlug: string, attachmentId: string, data: UpdateAttachmentData): Promise<Attachment> {
    return this.request<Attachment>(`/workspaces/${workspaceSlug}/attachments/${attachmentId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteAttachment(workspaceSlug: string, attachmentId: string): Promise<void> {
    return this.request<void>(`/workspaces/${workspaceSlug}/attachments/${attachmentId}`, {
      method: 'DELETE',
    })
  }

  // ---------------------------------------------------------------------------
  // AI (workspace-scoped)
  // ---------------------------------------------------------------------------

  /**
   * Generate a plan using AI with SSE streaming support.
   * Returns an EventSource URL for streaming, or JSON response for non-streaming.
   * @param workspaceSlug - Workspace identifier
   * @param data - Generation request with prompt and options
   * @param onEvent - Optional callback for SSE events (when stream=true)
   * @returns For non-streaming: { plan_id, title }. For streaming: use onEvent callback.
   */
  async generatePlanAI(
    workspaceSlug: string,
    data: AIGeneratePlanRequest,
    onEvent?: (event: { type: string; message?: string; data?: unknown }) => void
  ): Promise<{ plan_id: string; title: string } | void> {
    if (data.stream !== false && onEvent) {
      // SSE streaming mode
      const url = `${this.baseUrl}/workspaces/${workspaceSlug}/ai/generate`
      const token = this.getTokenManager().getAccessToken()

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...data, stream: true }),
      })

      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: 'AI generation failed' }))
        throw new ApiError(error.detail, response.status)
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
    return this.request<{ plan_id: string; title: string }>(`/workspaces/${workspaceSlug}/ai/generate`, {
      method: 'POST',
      body: JSON.stringify({ ...data, stream: false }),
    })
  }

  /**
   * Update an existing plan using AI based on natural language instruction.
   * @param workspaceSlug - Workspace identifier
   * @param planId - Plan to update
   * @param data - Update instruction
   * @returns Update result with change counts
   */
  async updatePlanAI(
    workspaceSlug: string,
    planId: string,
    data: AIUpdatePlanRequest
  ): Promise<AIUpdatePlanResponse> {
    return this.request<AIUpdatePlanResponse>(`/workspaces/${workspaceSlug}/ai/plans/${planId}/update`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  /**
   * Generate an AI attachment for a card.
   * @param workspaceSlug - Workspace identifier
   * @param cardId - Card to generate attachment for
   * @param data - Attachment type and title
   * @returns Generated attachment
   */
  async generateAttachmentAI(
    workspaceSlug: string,
    cardId: string,
    data: AIGenerateAttachmentRequest
  ): Promise<Attachment> {
    return this.request<Attachment>(`/workspaces/${workspaceSlug}/ai/cards/${cardId}/attachment`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  /**
   * Send a message to an AI chat thread.
   * @param workspaceSlug - Workspace identifier
   * @param threadId - Thread for the conversation
   * @param data - Chat message
   * @returns AI response message
   */
  async chatAI(
    workspaceSlug: string,
    threadId: string,
    data: AIChatRequest
  ): Promise<AIChatResponse> {
    return this.request<AIChatResponse>(`/workspaces/${workspaceSlug}/ai/threads/${threadId}/chat`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  /**
   * Send a message in a plan-level AI chat thread.
   * Persists messages and applies plan updates.
   * @param workspaceSlug - Workspace identifier
   * @param planId - Plan ID
   * @param threadId - Thread ID for the conversation
   * @param message - User message
   * @returns AI response with message and update result
   */
  async planChatAI(
    workspaceSlug: string,
    planId: string,
    threadId: string,
    message: string
  ): Promise<AIPlanChatResponse> {
    return this.request<AIPlanChatResponse>(`/workspaces/${workspaceSlug}/ai/plans/${planId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ thread_id: threadId, message }),
    })
  }

  // ---------------------------------------------------------------------------
  // Share Management (workspace-scoped)
  // ---------------------------------------------------------------------------

  /**
   * Create a public share link for a plan.
   * If a share already exists, returns the existing share.
   * @param workspaceSlug - Workspace identifier
   * @param planId - Plan to share
   * @returns Share object with token for generating the link
   */
  async createShare(workspaceSlug: string, planId: string): Promise<PlanShare> {
    return this.request<PlanShare>(`/workspaces/${workspaceSlug}/plans/${planId}/share`, {
      method: 'POST',
    })
  }

  /**
   * Get the current share for a plan.
   * @param workspaceSlug - Workspace identifier
   * @param planId - Plan ID
   * @returns Share object or null if no active share exists
   */
  async getShare(workspaceSlug: string, planId: string): Promise<PlanShare | null> {
    return this.request<PlanShare | null>(`/workspaces/${workspaceSlug}/plans/${planId}/share`)
  }

  /**
   * Revoke a public share link for a plan.
   * @param workspaceSlug - Workspace identifier
   * @param planId - Plan ID
   */
  async deleteShare(workspaceSlug: string, planId: string): Promise<void> {
    return this.request<void>(`/workspaces/${workspaceSlug}/plans/${planId}/share`, {
      method: 'DELETE',
    })
  }

  // ---------------------------------------------------------------------------
  // Public Share (no auth required)
  // ---------------------------------------------------------------------------

  /**
   * Get a shared plan by token (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @returns Shared plan with cards
   */
  async getSharedPlan(token: string): Promise<SharedPlanWithCards> {
    return this.request<SharedPlanWithCards>(`/public/share/${token}`)
  }

  /**
   * Get all attachments for a shared plan (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @returns List of attachments
   */
  async getSharedAttachments(token: string): Promise<SharedAttachment[]> {
    return this.request<SharedAttachment[]>(`/public/share/${token}/attachments`)
  }

  /**
   * Get attachments for a specific card in a shared plan (public endpoint - no auth required).
   * @param token - Share token from the URL
   * @param cardId - Card ID
   * @returns List of attachments for the card
   */
  async getSharedCardAttachments(token: string, cardId: string): Promise<SharedAttachment[]> {
    return this.request<SharedAttachment[]>(`/public/share/${token}/cards/${cardId}/attachments`)
  }
}

export const api = new ApiClient()
