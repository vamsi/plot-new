import { server } from '@/test/mocks/server'
import { http, HttpResponse } from 'msw'
import { CONFIG } from '@/config'
import { createMockPlot, createMockTask } from '@/test/mocks/factories'
import { api, AuthError, RateLimitError, ValidationError } from '@/lib/api'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setToken(access = 'test-access-token', refresh = 'test-refresh-token') {
  localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, access)
  localStorage.setItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN, refresh)
}

function clearTokens() {
  localStorage.removeItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)
  localStorage.removeItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  clearTokens()
})

// =============================================================================
// Core request behavior
// =============================================================================

describe('ApiClient core request', () => {
  it('adds Authorization header from localStorage token', async () => {
    let capturedAuth: string | null = null

    server.use(
      http.get('/api/users/me', ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({
          id: 'user-1',
          email: 'test@example.com',
          username: 'testuser',
          full_name: 'Test User',
          avatar_url: null,
          is_active: true,
          is_verified: true,
          is_onboarded: true,
          role: null,
          company: null,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        })
      })
    )

    setToken('my-token-123')
    await api.getCurrentUser()
    expect(capturedAuth).toBe('Bearer my-token-123')
  })

  it('retries on 401 after successful token refresh', async () => {
    let callCount = 0

    server.use(
      http.get('/api/users/me', () => {
        callCount++
        if (callCount === 1) {
          return HttpResponse.json({ detail: 'Token expired' }, { status: 401 })
        }
        return HttpResponse.json({
          id: 'user-1',
          email: 'test@example.com',
          username: 'testuser',
          full_name: 'Test User',
          avatar_url: null,
          is_active: true,
          is_verified: true,
          is_onboarded: true,
          role: null,
          company: null,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        })
      }),
      http.post('/api/auth/refresh', () =>
        HttpResponse.json({
          access_token: 'refreshed-access-token',
          refresh_token: 'refreshed-refresh-token',
          token_type: 'bearer',
        })
      )
    )

    setToken('expired-token', 'valid-refresh')
    const user = await api.getCurrentUser()
    expect(user.id).toBe('user-1')
    expect(callCount).toBe(2) // First 401, then retry succeeds
  })

  it('deduplicates concurrent 401 refresh requests', async () => {
    let refreshCallCount = 0
    let meCallCount = 0

    server.use(
      http.get('/api/users/me', () => {
        meCallCount++
        if (meCallCount <= 2) {
          return HttpResponse.json({ detail: 'Token expired' }, { status: 401 })
        }
        return HttpResponse.json({
          id: 'user-1',
          email: 'test@example.com',
          username: 'testuser',
          full_name: 'Test User',
          avatar_url: null,
          is_active: true,
          is_verified: true,
          is_onboarded: true,
          role: null,
          company: null,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        })
      }),
      http.post('/api/auth/refresh', async () => {
        refreshCallCount++
        // Simulate latency so both requests hit while refresh is in-flight
        await new Promise((r) => setTimeout(r, 50))
        return HttpResponse.json({
          access_token: 'new-access',
          refresh_token: 'new-refresh',
          token_type: 'bearer',
        })
      })
    )

    setToken('expired', 'valid-refresh')

    // Fire two requests concurrently
    const results = await Promise.allSettled([
      api.getCurrentUser(),
      api.getCurrentUser(),
    ])

    // At most one refresh should have been triggered
    expect(refreshCallCount).toBe(1)

    // At least one should succeed (the one that retried after the shared refresh)
    const successes = results.filter((r) => r.status === 'fulfilled')
    expect(successes.length).toBeGreaterThanOrEqual(1)
  })

  it('throws RateLimitError with retryAfter on 429 response', async () => {
    server.use(
      http.get('/api/plots', () =>
        HttpResponse.json(
          { detail: 'Too many requests' },
          { status: 429, headers: { 'Retry-After': '30' } }
        )
      )
    )

    setToken()
    await expect(api.getPlots()).rejects.toThrow(RateLimitError)

    try {
      await api.getPlots()
    } catch (err) {
      expect(err).toBeInstanceOf(RateLimitError)
      expect((err as RateLimitError).retryAfter).toBe(30)
      expect((err as RateLimitError).status).toBe(429)
    }
  })

  it('throws ValidationError on 400 response', async () => {
    server.use(
      http.post('/api/plots', () =>
        HttpResponse.json({ detail: 'Name is required' }, { status: 400 })
      )
    )

    setToken()
    await expect(
      api.createPlot({ name: '' })
    ).rejects.toThrow(ValidationError)
  })

  it('returns undefined for 204 No Content', async () => {
    server.use(
      http.delete('/api/tasks/:taskId', () =>
        new HttpResponse(null, { status: 204 })
      )
    )

    setToken()
    const result = await api.deleteTask('task-1')
    expect(result).toBeUndefined()
  })

  it('throws AuthError and clears tokens when refresh fails', async () => {
    server.use(
      http.get('/api/users/me', () =>
        HttpResponse.json({ detail: 'Unauthorized' }, { status: 401 })
      ),
      http.post('/api/auth/refresh', () =>
        HttpResponse.json({ detail: 'Refresh token expired' }, { status: 401 })
      )
    )

    setToken('expired', 'also-expired')
    await expect(api.getCurrentUser()).rejects.toThrow(AuthError)

    // Tokens should be cleared after failed refresh
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBeNull()
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBeNull()
  })

  it('exportArtifact retries on 401 after refresh', async () => {
    let exportCallCount = 0

    server.use(
      http.get('/api/artifacts/:artifactId/export/:formatKey', () => {
        exportCallCount++
        if (exportCallCount === 1) {
          return HttpResponse.json({ detail: 'Token expired' }, { status: 401 })
        }
        return new HttpResponse('export-content', { status: 200, headers: { 'Content-Type': 'text/plain' } })
      }),
      http.post('/api/auth/refresh', () =>
        HttpResponse.json({
          access_token: 'new-access-token',
          refresh_token: 'new-refresh-token',
          token_type: 'bearer',
        })
      )
    )

    setToken('expired-token', 'valid-refresh')
    const blob = await api.exportArtifact('artifact-1', 'txt')
    expect(await blob.text()).toBe('export-content')
    expect(exportCallCount).toBe(2)
  })
})

// =============================================================================
// Resource methods
// =============================================================================

describe('ApiClient resource methods', () => {
  beforeEach(() => {
    setToken()
  })

  it('getPlots() returns paginated results', async () => {
    const mockPlot = createMockPlot({ name: 'My Campaign' })
    server.use(
      http.get('/api/plots', () =>
        HttpResponse.json({
          items: [mockPlot],
          total: 1,
          limit: 50,
          offset: 0,
        })
      )
    )

    const result = await api.getPlots()
    expect(result.items).toHaveLength(1)
    expect(result.items[0].name).toBe('My Campaign')
    expect(result.total).toBe(1)
  })

  it('createPlot() sends POST and returns plot', async () => {
    const mockPlot = createMockPlot({ name: 'New Plot' })
    server.use(
      http.post('/api/plots', async ({ request }) => {
        const body = await request.json() as Record<string, unknown>
        expect(body.name).toBe('New Plot')
        return HttpResponse.json(mockPlot, { status: 201 })
      })
    )

    const result = await api.createPlot({ name: 'New Plot' })
    expect(result.name).toBe('New Plot')
  })

  it('updateTask() sends PATCH with correct data', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const taskId = 'task-update-1'

    server.use(
      http.patch(`/api/tasks/${taskId}`, async ({ request }) => {
        capturedBody = await request.json() as Record<string, unknown>
        return HttpResponse.json(createMockTask({ id: taskId, title: 'Updated Title' }))
      })
    )

    const result = await api.updateTask(taskId, { title: 'Updated Title', status: 'done' })
    expect(result.id).toBe(taskId)
    expect(capturedBody).toEqual({ title: 'Updated Title', status: 'done' })
  })

  it('deleteTask() sends DELETE and returns void', async () => {
    server.use(
      http.delete('/api/tasks/:taskId', () =>
        new HttpResponse(null, { status: 204 })
      )
    )

    const result = await api.deleteTask('task-1')
    expect(result).toBeUndefined()
  })
})

// =============================================================================
// Auth methods
// =============================================================================

describe('ApiClient auth methods', () => {
  it('sendCode() sends email for passwordless auth', async () => {
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post('/api/auth/send-code', async ({ request }) => {
        capturedBody = await request.json() as Record<string, unknown>
        return HttpResponse.json({
          message: 'Code sent',
          email: 'user@test.com',
          expires_in: 300,
        })
      })
    )

    const result = await api.sendCode('user@test.com')
    expect(capturedBody?.email).toBe('user@test.com')
    expect(result.message).toBe('Code sent')
    expect(result.expires_in).toBe(300)
  })

  it('verifyCode() stores tokens and fetches user profile', async () => {
    // Default handlers cover verify-code and users/me, so this should work
    clearTokens()

    const result = await api.verifyCode('test@example.com', '123456')
    expect(result.user.id).toBe('user-1')
    expect(result.user.email).toBe('test@example.com')
    expect(result.isNewUser).toBe(false)

    // Tokens should be stored
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBe('mock-access-token')
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBe('mock-refresh-token')
  })

  it('logout() clears tokens', async () => {
    setToken()
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).not.toBeNull()

    await api.logout()

    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBeNull()
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBeNull()
  })

  it('logout() clears tokens even if API call fails', async () => {
    server.use(
      http.post('/api/auth/logout', () =>
        HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      )
    )

    setToken()

    // api.logout() uses try/finally (no catch), so the error propagates
    // but tokens should still be cleared in the finally block
    try {
      await api.logout()
    } catch {
      // Expected - the 500 error propagates
    }

    // Tokens should still be cleared despite the server error
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN)).toBeNull()
    expect(localStorage.getItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN)).toBeNull()
  })
})
