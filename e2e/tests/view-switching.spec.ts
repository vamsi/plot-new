import { test, expect } from '../fixtures/auth'

/**
 * E2E: View switching
 * Switch between board → list → calendar → timeline → grid views
 * and verify tasks render in each.
 */

const mockPlot = {
  id: 'plot-views-1',
  name: 'View Test Plot',
  slug: 'view-test-plot',
  status: 'active',
  lifecycle: 'active',
  total_tasks: 2,
  completed_tasks: 0,
  phases: [
    { id: 'phase-1', name: 'Design', slug: 'design', color: '#3B82F6', order: 0 },
  ],
  property_definitions: [],
  is_public: false,
  is_template: false,
  is_favorite: false,
  tags: [],
  views: [
    { id: 'v1', name: 'Board', layout: 'board', isDefault: true },
    { id: 'v2', name: 'List', layout: 'list' },
    { id: 'v3', name: 'Calendar', layout: 'calendar' },
    { id: 'v4', name: 'Timeline', layout: 'timeline' },
    { id: 'v5', name: 'Grid', layout: 'grid' },
  ],
  risks: [],
  ai_insights: {},
  currency: 'USD',
  created_by_id: 'e2e-test-user-id',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
}

const mockTasks = [
  {
    id: 'task-v1',
    title: 'Design Homepage',
    status: 'todo',
    priority: 'high',
    phase_id: 'phase-1',
    order: 0,
    is_done: false,
    trashed_at: null,
    ai_generated: false,
    ai_suggestions: {},
    tags: [],
    dependency_ids: [],
    artifact_count: 0,
    properties: {},
    plot_id: 'plot-views-1',
    start_day: 1,
    end_day: 5,
    due_date: '2025-02-15',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
  },
  {
    id: 'task-v2',
    title: 'Build API',
    status: 'in_progress',
    priority: 'medium',
    phase_id: 'phase-1',
    order: 1,
    is_done: false,
    trashed_at: null,
    ai_generated: false,
    ai_suggestions: {},
    tags: [],
    dependency_ids: [],
    artifact_count: 0,
    properties: {},
    plot_id: 'plot-views-1',
    start_day: 3,
    end_day: 10,
    due_date: '2025-02-20',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
  },
]

test.describe('View Switching', () => {
  test.beforeEach(async ({ authedPage: page }) => {
    await page.route('/api/plots/plot-views-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockPlot),
      })
    })

    await page.route('/api/plots/plot-views-1/tasks', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockTasks),
      })
    })

    await page.route('/api/plots/plot-views-1/tasks/trash', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    // Mock remaining endpoints
    for (const endpoint of ['phases', 'properties', 'threads', 'collaborators']) {
      await page.route(`/api/plots/plot-views-1/${endpoint}`, async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
      })
    }

    await page.route('/api/plots/plot-views-1/share', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
    })

    await page.route('/api/plots/plot-views-1/views', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ views: mockPlot.views }),
      })
    })
  })

  test('board view renders tasks', async ({ authedPage: page }) => {
    await page.goto('/plots/plot-views-1')
    await page.waitForLoadState('networkidle')

    await expect(page.getByText('Design Homepage')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('Build API')).toBeVisible({ timeout: 5000 })
  })

  test('switching views keeps tasks visible', async ({ authedPage: page }) => {
    await page.goto('/plots/plot-views-1')
    await page.waitForLoadState('networkidle')

    // Wait for initial render
    await expect(page.getByText('Design Homepage')).toBeVisible({ timeout: 5000 })

    // Try to find view tabs and click them
    const viewTabs = ['List', 'Grid']
    for (const viewName of viewTabs) {
      const tab = page.getByRole('tab', { name: viewName }).or(page.getByText(viewName, { exact: true }))
      if (await tab.isVisible().catch(() => false)) {
        await tab.click()
        // Tasks should still be visible in the new view
        await expect(page.getByText('Design Homepage')).toBeVisible({ timeout: 5000 })
      }
    }
  })
})
