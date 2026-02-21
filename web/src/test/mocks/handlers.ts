import { http, HttpResponse } from 'msw'
import { createMockPlot, createMockTask } from './factories'

/**
 * Default API handlers for tests.
 * These provide sensible defaults — override per-test with `server.use(...)`.
 */
export const handlers = [
  // Auth
  http.post('/api/auth/send-code', () =>
    HttpResponse.json({ message: 'Code sent', email: 'test@example.com', expires_in: 300 })
  ),

  http.post('/api/auth/verify-code', () =>
    HttpResponse.json({
      access_token: 'mock-access-token',
      refresh_token: 'mock-refresh-token',
      token_type: 'bearer',
      is_new_user: false,
      resolved_invites: [],
    })
  ),

  http.post('/api/auth/refresh', () =>
    HttpResponse.json({
      access_token: 'mock-refreshed-access-token',
      refresh_token: 'mock-refreshed-refresh-token',
      token_type: 'bearer',
    })
  ),

  http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),

  // Users
  http.get('/api/users/me', () =>
    HttpResponse.json({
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
  ),

  // Plots
  http.get('/api/plots', () =>
    HttpResponse.json({
      items: [createMockPlot()],
      total: 1,
      limit: 50,
      offset: 0,
    })
  ),

  http.get('/api/plots/shared', () =>
    HttpResponse.json({ items: [], total: 0 })
  ),

  http.get('/api/plots/:plotId', ({ params }) =>
    HttpResponse.json(createMockPlot({ id: params.plotId as string }))
  ),

  http.post('/api/plots', async ({ request }) => {
    const body = await request.json() as Record<string, unknown>
    return HttpResponse.json(createMockPlot({ name: body.name as string }), { status: 201 })
  }),

  http.patch('/api/plots/:plotId', async ({ params, request }) => {
    const body = await request.json() as Record<string, unknown>
    return HttpResponse.json(createMockPlot({ id: params.plotId as string, ...body }))
  }),

  http.delete('/api/plots/:plotId', () => new HttpResponse(null, { status: 204 })),

  // Tasks
  http.get('/api/plots/:plotId/tasks', () =>
    HttpResponse.json([createMockTask()])
  ),

  http.post('/api/plots/:plotId/tasks', async ({ params, request }) => {
    const body = await request.json() as Record<string, unknown>
    return HttpResponse.json(
      createMockTask({ plot_id: params.plotId as string, title: body.title as string }),
      { status: 201 }
    )
  }),

  http.get('/api/tasks/:taskId', ({ params }) =>
    HttpResponse.json(createMockTask({ id: params.taskId as string }))
  ),

  http.patch('/api/tasks/:taskId', async ({ params, request }) => {
    const body = await request.json() as Record<string, unknown>
    return HttpResponse.json(createMockTask({ id: params.taskId as string, ...body }))
  }),

  http.delete('/api/tasks/:taskId', () => new HttpResponse(null, { status: 204 })),

  http.get('/api/plots/:plotId/tasks/trash', () => HttpResponse.json([])),

  http.post('/api/tasks/:taskId/trash', ({ params }) =>
    HttpResponse.json(createMockTask({
      id: params.taskId as string,
      trashed_at: new Date().toISOString(),
    }))
  ),

  http.post('/api/tasks/:taskId/restore', ({ params }) =>
    HttpResponse.json(createMockTask({ id: params.taskId as string, trashed_at: null }))
  ),

  // Threads
  http.get('/api/tasks/:taskId/threads', () => HttpResponse.json([])),
  http.get('/api/plots/:plotId/threads', () => HttpResponse.json([])),

  http.post('/api/tasks/:taskId/threads', () =>
    HttpResponse.json({
      id: 'thread-1',
      title: null,
      is_active: true,
      is_primary: false,
      model: 'claude-sonnet',
      task_id: 'task-1',
      plot_id: null,
      created_by_id: 'user-1',
      message_count: 0,
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:00Z',
    })
  ),

  http.get('/api/threads/:threadId/messages', () => HttpResponse.json([])),

  // Phases
  http.get('/api/plots/:plotId/phases', () => HttpResponse.json([])),

  // Properties
  http.get('/api/plots/:plotId/properties', () => HttpResponse.json([])),

  // Collaborators
  http.get('/api/plots/:plotId/collaborators', () => HttpResponse.json([])),

  // Share
  http.get('/api/plots/:plotId/share', () => HttpResponse.json(null)),
]
