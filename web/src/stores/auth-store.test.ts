import { server } from '@/test/mocks/server'
import { http, HttpResponse } from 'msw'
import { CONFIG } from '@/config'
import { useAuthStore } from '@/stores/auth-store'

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  useAuthStore.setState({
    isAuthenticated: false,
    isLoading: false,
    authChecked: false,
    user: null,
    credits: 0,
    error: null,
    rateLimitRetryAfter: null,
    authStep: 'email',
    pendingEmail: null,
    codeExpiresIn: null,
    isNewUser: false,
    resolvedInvites: [],
  })
  localStorage.clear()
})

// =============================================================================
// sendCode
// =============================================================================

describe('sendCode', () => {
  it('sends email to API and transitions to code step', async () => {
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post('/api/auth/send-code', async ({ request }) => {
        capturedBody = await request.json() as Record<string, unknown>
        return HttpResponse.json({
          message: 'Code sent',
          email: 'test@example.com',
          expires_in: 300,
        })
      })
    )

    const result = await useAuthStore.getState().sendCode('test@example.com')

    expect(result).toBe(true)
    expect(capturedBody?.email).toBe('test@example.com')

    const state = useAuthStore.getState()
    expect(state.authStep).toBe('code')
    expect(state.pendingEmail).toBe('test@example.com')
    expect(state.codeExpiresIn).toBe(300)
    expect(state.error).toBeNull()
    expect(state.isLoading).toBe(false)
  })

  it('sets error on failure', async () => {
    server.use(
      http.post('/api/auth/send-code', () =>
        HttpResponse.json({ detail: 'Invalid email' }, { status: 400 })
      )
    )

    const result = await useAuthStore.getState().sendCode('bad-email')
    expect(result).toBe(false)

    const state = useAuthStore.getState()
    expect(state.error).toBe('Invalid email')
    expect(state.authStep).toBe('email') // Should NOT transition
    expect(state.isLoading).toBe(false)
  })

  it('handles rate limit error with retryAfter', async () => {
    server.use(
      http.post('/api/auth/send-code', () =>
        HttpResponse.json(
          { detail: 'Too many requests' },
          { status: 429, headers: { 'Retry-After': '45' } }
        )
      )
    )

    const result = await useAuthStore.getState().sendCode('test@example.com')
    expect(result).toBe(false)

    const state = useAuthStore.getState()
    expect(state.rateLimitRetryAfter).toBe(45)
    expect(state.error).toBeTruthy()
  })
})

// =============================================================================
// verifyCode
// =============================================================================

describe('verifyCode', () => {
  it('stores tokens and sets user on success', async () => {
    // First set up the pendingEmail (simulate completing sendCode step)
    useAuthStore.setState({ authStep: 'code', pendingEmail: 'test@example.com' })

    // Default handlers cover /api/auth/verify-code and /api/users/me
    const result = await useAuthStore.getState().verifyCode('123456')

    expect(result).toBe(true)

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.authStep).toBe('authenticated')
    expect(state.user).not.toBeNull()
    expect(state.user?.email).toBe('test@example.com')
    expect(state.user?.name).toBe('Test User')
    expect(state.error).toBeNull()
    expect(state.isLoading).toBe(false)

    // Tokens should be stored
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBe('mock-access-token')
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBe('mock-refresh-token')
  })

  it('returns false when no pending email', async () => {
    useAuthStore.setState({ pendingEmail: null, authStep: 'email' })

    const result = await useAuthStore.getState().verifyCode('123456')
    expect(result).toBe(false)

    const state = useAuthStore.getState()
    expect(state.error).toBe('No email provided. Please start over.')
    expect(state.isAuthenticated).toBe(false)
  })

  it('sets error on invalid code', async () => {
    useAuthStore.setState({ authStep: 'code', pendingEmail: 'test@example.com' })

    server.use(
      http.post('/api/auth/verify-code', () =>
        HttpResponse.json({ detail: 'Invalid code' }, { status: 400 })
      )
    )

    const result = await useAuthStore.getState().verifyCode('wrong')
    expect(result).toBe(false)

    const state = useAuthStore.getState()
    expect(state.error).toBe('Invalid code')
    expect(state.isAuthenticated).toBe(false)
    expect(state.isLoading).toBe(false)
  })
})

// =============================================================================
// logout
// =============================================================================

describe('logout', () => {
  it('clears user and tokens', async () => {
    // Set up as authenticated
    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'token')
    localStorage.setItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN, 'refresh')
    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: 'user-1',
        name: 'Test',
        email: 'test@example.com',
        username: 'test',
        isVerified: true,
        isOnboarded: true,
      },
      authStep: 'authenticated',
    })

    await useAuthStore.getState().logout()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(false)
    expect(state.user).toBeNull()
    expect(state.authStep).toBe('email')
    expect(state.credits).toBe(0)

    // Tokens should be cleared
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBeNull()
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBeNull()
  })

  it('clears state even if API logout fails', async () => {
    server.use(
      http.post('/api/auth/logout', () =>
        HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      )
    )

    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'token')
    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: 'user-1',
        name: 'Test',
        email: 'test@example.com',
        username: 'test',
        isVerified: true,
        isOnboarded: true,
      },
    })

    await useAuthStore.getState().logout()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(false)
    expect(state.user).toBeNull()
  })
})

// =============================================================================
// checkAuth
// =============================================================================

describe('checkAuth', () => {
  it('restores session from stored token', async () => {
    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'valid-token')
    localStorage.setItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN, 'valid-refresh')

    await useAuthStore.getState().checkAuth()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.authChecked).toBe(true)
    expect(state.user).not.toBeNull()
    expect(state.user?.email).toBe('test@example.com')
    expect(state.authStep).toBe('authenticated')
    expect(state.isLoading).toBe(false)
  })

  it('sets unauthenticated when no token exists', async () => {
    // localStorage is clear (no tokens)
    await useAuthStore.getState().checkAuth()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(false)
    expect(state.authChecked).toBe(true)
    expect(state.user).toBeNull()
    expect(state.authStep).toBe('email')
  })

  it('sets unauthenticated when token is invalid', async () => {
    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'invalid-token')

    server.use(
      http.get('/api/users/me', () =>
        HttpResponse.json({ detail: 'Unauthorized' }, { status: 401 })
      ),
      // Refresh also fails
      http.post('/api/auth/refresh', () =>
        HttpResponse.json({ detail: 'Invalid' }, { status: 401 })
      )
    )

    await useAuthStore.getState().checkAuth()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(false)
    expect(state.authChecked).toBe(true)
    expect(state.user).toBeNull()
  })
})

// =============================================================================
// completeOnboarding
// =============================================================================

describe('completeOnboarding', () => {
  it('updates user with onboarding data', async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: 'user-1',
        name: 'Test',
        email: 'test@example.com',
        username: 'test',
        isVerified: true,
        isOnboarded: false,
      },
    })

    server.use(
      http.post('/api/users/onboarding', async ({ request }) => {
        const body = await request.json() as Record<string, unknown>
        return HttpResponse.json({
          user: {
            id: 'user-1',
            email: 'test@example.com',
            username: 'test',
            full_name: body.full_name,
            avatar_url: null,
            is_active: true,
            is_verified: true,
            is_onboarded: true,
            role: body.role,
            company: body.company || null,
            created_at: '2025-01-01T00:00:00Z',
            updated_at: '2025-01-01T00:00:00Z',
          },
        })
      })
    )

    localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'token')
    const result = await useAuthStore.getState().completeOnboarding({
      fullName: 'Jane Doe',
      role: 'marketer',
      company: 'Acme Inc',
    })

    expect(result.success).toBe(true)

    const state = useAuthStore.getState()
    expect(state.user?.name).toBe('Jane Doe')
    expect(state.user?.isOnboarded).toBe(true)
    expect(state.isLoading).toBe(false)
    expect(state.error).toBeNull()
  })
})
