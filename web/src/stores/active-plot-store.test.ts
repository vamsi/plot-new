import { server } from '@/test/mocks/server'
import { http, HttpResponse } from 'msw'
import { CONFIG } from '@/config'
import { createMockPlot, createMockTask } from '@/test/mocks/factories'
import { useActivePlotStore } from '@/stores/active-plot-store'

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

const initialState = useActivePlotStore.getState()

beforeEach(() => {
  useActivePlotStore.setState({
    currentPlot: null,
    tasks: [],
    trashedTasks: [],
    isLoading: false,
    error: null,
    currentView: 'board',
    showInsights: false,
  })
  localStorage.setItem(CONFIG.STORAGE_KEYS.ACCESS_TOKEN, 'test-token')
  localStorage.setItem(CONFIG.STORAGE_KEYS.REFRESH_TOKEN, 'test-refresh')
})

afterEach(() => {
  localStorage.clear()
})

// =============================================================================
// fetchPlot
// =============================================================================

describe('fetchPlot', () => {
  it('sets currentPlot and tasks on success', async () => {
    const mockPlot = createMockPlot({ id: 'plot-100', name: 'Campaign' })
    const mockTask = createMockTask({ id: 'task-100', plot_id: 'plot-100', title: 'Write copy' })

    server.use(
      http.get('/api/plots/plot-100', () => HttpResponse.json(mockPlot)),
      http.get('/api/plots/plot-100/tasks', () => HttpResponse.json([mockTask]))
    )

    await useActivePlotStore.getState().fetchPlot('plot-100')

    const state = useActivePlotStore.getState()
    expect(state.currentPlot?.id).toBe('plot-100')
    expect(state.currentPlot?.name).toBe('Campaign')
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].title).toBe('Write copy')
    expect(state.isLoading).toBe(false)
    expect(state.error).toBeNull()
  })

  it('sets error on API failure', async () => {
    server.use(
      http.get('/api/plots/nonexistent', () =>
        HttpResponse.json({ detail: 'Plot not found' }, { status: 404 })
      )
    )

    await useActivePlotStore.getState().fetchPlot('nonexistent')

    const state = useActivePlotStore.getState()
    expect(state.error).toBeTruthy()
    expect(state.currentPlot).toBeNull()
    expect(state.tasks).toHaveLength(0)
    expect(state.isLoading).toBe(false)
  })

  it('sets isLoading true during fetch', async () => {
    // Check that isLoading is set before the fetch completes
    const fetchPromise = useActivePlotStore.getState().fetchPlot('plot-1')

    // isLoading should be true immediately
    expect(useActivePlotStore.getState().isLoading).toBe(true)

    await fetchPromise
    expect(useActivePlotStore.getState().isLoading).toBe(false)
  })
})

// =============================================================================
// createTask
// =============================================================================

describe('createTask', () => {
  it('adds task to list and refreshes plot', async () => {
    const mockPlot = createMockPlot({ id: 'plot-200', total_tasks: 2 })
    useActivePlotStore.setState({
      currentPlot: createMockPlot({ id: 'plot-200', total_tasks: 1 }),
      tasks: [],
    })

    const newTask = createMockTask({ id: 'task-new', plot_id: 'plot-200', title: 'New Task' })

    server.use(
      http.post('/api/plots/plot-200/tasks', () =>
        HttpResponse.json(newTask, { status: 201 })
      ),
      http.get('/api/plots/plot-200', () => HttpResponse.json(mockPlot))
    )

    const result = await useActivePlotStore.getState().createTask('plot-200', { title: 'New Task' })

    expect(result).not.toBeNull()
    expect(result?.title).toBe('New Task')

    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].id).toBe('task-new')
    // Plot should be refreshed with updated total_tasks
    expect(state.currentPlot?.total_tasks).toBe(2)
  })

  it('returns null on failure', async () => {
    server.use(
      http.post('/api/plots/plot-bad/tasks', () =>
        HttpResponse.json({ detail: 'Validation error' }, { status: 400 })
      )
    )

    const result = await useActivePlotStore.getState().createTask('plot-bad', { title: 'Fail' })
    expect(result).toBeNull()

    const state = useActivePlotStore.getState()
    expect(state.error).toBeTruthy()
  })
})

// =============================================================================
// deleteTask
// =============================================================================

describe('deleteTask', () => {
  it('optimistically removes task from list', async () => {
    const task1 = createMockTask({ id: 'task-d1' })
    const task2 = createMockTask({ id: 'task-d2' })
    const plot = createMockPlot({ id: 'plot-del', total_tasks: 1 })

    useActivePlotStore.setState({ tasks: [task1, task2], currentPlot: plot })

    server.use(
      http.delete('/api/tasks/task-d1', () => new HttpResponse(null, { status: 204 })),
      http.get('/api/plots/plot-del', () => HttpResponse.json({ ...plot, total_tasks: 1 }))
    )

    const result = await useActivePlotStore.getState().deleteTask('task-d1')
    expect(result).toBe(true)

    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].id).toBe('task-d2')
  })

  it('reverts on failure', async () => {
    const task1 = createMockTask({ id: 'task-fail' })
    useActivePlotStore.setState({ tasks: [task1], currentPlot: null })

    server.use(
      http.delete('/api/tasks/task-fail', () =>
        HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      )
    )

    const result = await useActivePlotStore.getState().deleteTask('task-fail')
    expect(result).toBe(false)

    // Task should be restored
    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].id).toBe('task-fail')
  })
})

// =============================================================================
// updateTask (local state update)
// =============================================================================

describe('updateTask', () => {
  it('updates task in the list', () => {
    const task = createMockTask({ id: 'task-u1', title: 'Old Title', status: 'todo' })
    useActivePlotStore.setState({ tasks: [task] })

    useActivePlotStore.getState().updateTask('task-u1', { title: 'New Title', status: 'done' })

    const state = useActivePlotStore.getState()
    expect(state.tasks[0].title).toBe('New Title')
    expect(state.tasks[0].status).toBe('done')
  })

  it('does not affect other tasks', () => {
    const task1 = createMockTask({ id: 'task-u1', title: 'Task 1' })
    const task2 = createMockTask({ id: 'task-u2', title: 'Task 2' })
    useActivePlotStore.setState({ tasks: [task1, task2] })

    useActivePlotStore.getState().updateTask('task-u1', { title: 'Updated' })

    const state = useActivePlotStore.getState()
    expect(state.tasks[0].title).toBe('Updated')
    expect(state.tasks[1].title).toBe('Task 2')
  })
})

// =============================================================================
// trashTask
// =============================================================================

describe('trashTask', () => {
  it('optimistically moves task from tasks to trashedTasks', async () => {
    const task = createMockTask({ id: 'task-trash', title: 'Trash Me' })
    const plot = createMockPlot({ id: 'plot-tr' })
    useActivePlotStore.setState({ tasks: [task], trashedTasks: [], currentPlot: plot })

    server.use(
      http.post('/api/tasks/task-trash/trash', () =>
        HttpResponse.json(createMockTask({ id: 'task-trash', trashed_at: '2025-06-01T00:00:00Z' }))
      ),
      http.get('/api/plots/plot-tr', () => HttpResponse.json(plot))
    )

    const result = await useActivePlotStore.getState().trashTask('task-trash')
    expect(result).toBe(true)

    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(0)
    expect(state.trashedTasks).toHaveLength(1)
    expect(state.trashedTasks[0].id).toBe('task-trash')
  })

  it('reverts on failure', async () => {
    const task = createMockTask({ id: 'task-trash-fail', title: 'Keep Me' })
    useActivePlotStore.setState({ tasks: [task], trashedTasks: [], currentPlot: null })

    server.use(
      http.post('/api/tasks/task-trash-fail/trash', () =>
        HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      )
    )

    const result = await useActivePlotStore.getState().trashTask('task-trash-fail')
    expect(result).toBe(false)

    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].id).toBe('task-trash-fail')
    expect(state.trashedTasks).toHaveLength(0)
  })
})

// =============================================================================
// restoreTask
// =============================================================================

describe('restoreTask', () => {
  it('moves task back from trash', async () => {
    const trashedTask = createMockTask({ id: 'task-restore', trashed_at: '2025-06-01T00:00:00Z' })
    const restoredTask = createMockTask({ id: 'task-restore', trashed_at: null })
    const plot = createMockPlot({ id: 'plot-r' })

    useActivePlotStore.setState({ tasks: [], trashedTasks: [trashedTask], currentPlot: plot })

    server.use(
      http.post('/api/tasks/task-restore/restore', () => HttpResponse.json(restoredTask)),
      http.get('/api/plots/plot-r', () => HttpResponse.json(plot))
    )

    const result = await useActivePlotStore.getState().restoreTask('task-restore')
    expect(result).toBe(true)

    const state = useActivePlotStore.getState()
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].id).toBe('task-restore')
    expect(state.trashedTasks).toHaveLength(0)
  })

  it('returns false on failure', async () => {
    const trashedTask = createMockTask({ id: 'task-restore-fail', trashed_at: '2025-06-01T00:00:00Z' })
    useActivePlotStore.setState({ tasks: [], trashedTasks: [trashedTask], currentPlot: null })

    server.use(
      http.post('/api/tasks/task-restore-fail/restore', () =>
        HttpResponse.json({ detail: 'Error' }, { status: 500 })
      )
    )

    const result = await useActivePlotStore.getState().restoreTask('task-restore-fail')
    expect(result).toBe(false)
  })
})

// =============================================================================
// View Settings
// =============================================================================

describe('setCurrentView', () => {
  it('changes the view', () => {
    expect(useActivePlotStore.getState().currentView).toBe('board')

    useActivePlotStore.getState().setCurrentView('list')
    expect(useActivePlotStore.getState().currentView).toBe('list')

    useActivePlotStore.getState().setCurrentView('calendar')
    expect(useActivePlotStore.getState().currentView).toBe('calendar')
  })
})

// =============================================================================
// clearCurrentPlot
// =============================================================================

describe('clearCurrentPlot', () => {
  it('resets state', () => {
    useActivePlotStore.setState({
      currentPlot: createMockPlot(),
      tasks: [createMockTask()],
      trashedTasks: [createMockTask({ trashed_at: '2025-01-01T00:00:00Z' })],
      error: 'some error',
    })

    useActivePlotStore.getState().clearCurrentPlot()

    const state = useActivePlotStore.getState()
    expect(state.currentPlot).toBeNull()
    expect(state.tasks).toHaveLength(0)
    expect(state.trashedTasks).toHaveLength(0)
    expect(state.error).toBeNull()
  })
})
