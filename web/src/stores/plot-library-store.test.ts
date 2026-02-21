import { server } from '@/test/mocks/server'
import { http, HttpResponse } from 'msw'
import { CONFIG } from '@/config'
import { createMockPlot } from '@/test/mocks/factories'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import { useActivePlotStore } from '@/stores/active-plot-store'

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  usePlotLibraryStore.setState({
    plots: [],
    plotsTotal: 0,
    plotsLoading: false,
    plotsError: null,
    plotsCursor: null,
    favorites: [],
    favoritesLoading: false,
    recentPlots: [],
    recentPlotsLoading: false,
    sharedPlots: [],
    sharedPlotsLoading: false,
  })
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
// fetchPlots
// =============================================================================

describe('fetchPlots', () => {
  it('loads plots from API', async () => {
    const plot1 = createMockPlot({ id: 'plot-lib-1', name: 'Campaign A' })
    const plot2 = createMockPlot({ id: 'plot-lib-2', name: 'Campaign B' })

    server.use(
      http.get('/api/plots', () =>
        HttpResponse.json({
          items: [plot1, plot2],
          total: 2,
          limit: 50,
          offset: 0,
        })
      )
    )

    await usePlotLibraryStore.getState().fetchPlots()

    const state = usePlotLibraryStore.getState()
    expect(state.plots).toHaveLength(2)
    expect(state.plots[0].name).toBe('Campaign A')
    expect(state.plots[1].name).toBe('Campaign B')
    expect(state.plotsTotal).toBe(2)
    expect(state.plotsLoading).toBe(false)
    expect(state.plotsError).toBeNull()
  })

  it('handles error', async () => {
    server.use(
      http.get('/api/plots', () =>
        HttpResponse.json({ detail: 'Server error' }, { status: 500 })
      )
    )

    await usePlotLibraryStore.getState().fetchPlots()

    const state = usePlotLibraryStore.getState()
    expect(state.plotsError).toBeTruthy()
    expect(state.plotsLoading).toBe(false)
  })

  it('passes is_template=false to the API', async () => {
    let capturedUrl = ''

    server.use(
      http.get('/api/plots', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 })
      })
    )

    await usePlotLibraryStore.getState().fetchPlots()
    expect(capturedUrl).toContain('is_template=false')
  })
})

// =============================================================================
// createPlot
// =============================================================================

describe('createPlot', () => {
  it('adds to list', async () => {
    const existing = createMockPlot({ id: 'existing-1', name: 'Old Plot' })
    usePlotLibraryStore.setState({ plots: [existing] })

    const newPlot = createMockPlot({ id: 'new-1', name: 'New Plot' })

    server.use(
      http.post('/api/plots', () => HttpResponse.json(newPlot, { status: 201 }))
    )

    const result = await usePlotLibraryStore.getState().createPlot({ name: 'New Plot' })

    expect(result).not.toBeNull()
    expect(result?.name).toBe('New Plot')

    const state = usePlotLibraryStore.getState()
    // New plot should be prepended
    expect(state.plots).toHaveLength(2)
    expect(state.plots[0].id).toBe('new-1')
    expect(state.plots[1].id).toBe('existing-1')
  })

  it('returns null and sets error on failure', async () => {
    server.use(
      http.post('/api/plots', () =>
        HttpResponse.json({ detail: 'Failed' }, { status: 400 })
      )
    )

    const result = await usePlotLibraryStore.getState().createPlot({ name: '' })
    expect(result).toBeNull()

    const state = usePlotLibraryStore.getState()
    expect(state.plotsError).toBeTruthy()
  })
})

// =============================================================================
// deletePlot
// =============================================================================

describe('deletePlot', () => {
  it('removes from list after API success', async () => {
    const plot1 = createMockPlot({ id: 'del-1', name: 'Keep' })
    const plot2 = createMockPlot({ id: 'del-2', name: 'Delete' })
    usePlotLibraryStore.setState({ plots: [plot1, plot2] })

    server.use(
      http.delete('/api/plots/del-2', () => new HttpResponse(null, { status: 204 }))
    )

    const result = await usePlotLibraryStore.getState().deletePlot('del-2')
    expect(result).toBe(true)

    const state = usePlotLibraryStore.getState()
    expect(state.plots).toHaveLength(1)
    expect(state.plots[0].id).toBe('del-1')
  })

  it('keeps plot on failure and sets error', async () => {
    const plot = createMockPlot({ id: 'del-fail' })
    usePlotLibraryStore.setState({ plots: [plot] })

    server.use(
      http.delete('/api/plots/del-fail', () =>
        HttpResponse.json({ detail: 'Cannot delete' }, { status: 403 })
      )
    )

    const result = await usePlotLibraryStore.getState().deletePlot('del-fail')
    expect(result).toBe(false)

    const state = usePlotLibraryStore.getState()
    expect(state.plots).toHaveLength(1)
    expect(state.plotsError).toBeTruthy()
  })

  it('clears active plot if the deleted plot was active', async () => {
    const plot = createMockPlot({ id: 'del-active' })
    usePlotLibraryStore.setState({ plots: [plot] })
    useActivePlotStore.setState({ currentPlot: plot })

    server.use(
      http.delete('/api/plots/del-active', () => new HttpResponse(null, { status: 204 }))
    )

    await usePlotLibraryStore.getState().deletePlot('del-active')

    expect(useActivePlotStore.getState().currentPlot).toBeNull()
  })
})

// =============================================================================
// toggleFavorite
// =============================================================================

describe('toggleFavorite', () => {
  it('optimistically updates is_favorite', async () => {
    const plot = createMockPlot({ id: 'fav-1', is_favorite: false })
    usePlotLibraryStore.setState({ plots: [plot], favorites: [] })

    server.use(
      http.post('/api/plots/fav-1/favorite', () =>
        HttpResponse.json({ ...plot, is_favorite: true })
      )
    )

    const result = await usePlotLibraryStore.getState().toggleFavorite('fav-1')
    expect(result).toBe(true)

    const state = usePlotLibraryStore.getState()
    expect(state.plots[0].is_favorite).toBe(true)
    expect(state.favorites).toHaveLength(1)
  })

  it('reverts on failure', async () => {
    const plot = createMockPlot({ id: 'fav-fail', is_favorite: true })
    usePlotLibraryStore.setState({ plots: [plot], favorites: [plot] })

    server.use(
      http.post('/api/plots/fav-fail/favorite', () =>
        HttpResponse.json({ detail: 'Error' }, { status: 500 })
      )
    )

    const result = await usePlotLibraryStore.getState().toggleFavorite('fav-fail')
    expect(result).toBe(false)

    const state = usePlotLibraryStore.getState()
    // Should revert back to favorite
    expect(state.plots[0].is_favorite).toBe(true)
  })
})

// =============================================================================
// fetchSharedPlots
// =============================================================================

describe('fetchSharedPlots', () => {
  it('loads shared plots', async () => {
    const sharedPlot = createMockPlot({ id: 'shared-1', name: 'Shared Campaign' })

    server.use(
      http.get('/api/plots/shared', () =>
        HttpResponse.json({ items: [sharedPlot], total: 1 })
      )
    )

    await usePlotLibraryStore.getState().fetchSharedPlots()

    const state = usePlotLibraryStore.getState()
    expect(state.sharedPlots).toHaveLength(1)
    expect(state.sharedPlots[0].name).toBe('Shared Campaign')
    expect(state.sharedPlotsLoading).toBe(false)
  })

  it('handles failure gracefully', async () => {
    server.use(
      http.get('/api/plots/shared', () =>
        HttpResponse.json({ detail: 'Error' }, { status: 500 })
      )
    )

    await usePlotLibraryStore.getState().fetchSharedPlots()

    const state = usePlotLibraryStore.getState()
    expect(state.sharedPlotsLoading).toBe(false)
    // Should not crash - shared is non-critical
    expect(state.sharedPlots).toHaveLength(0)
  })
})
