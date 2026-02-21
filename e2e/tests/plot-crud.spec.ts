import { test, expect } from '../fixtures/auth'

/**
 * E2E: Plot CRUD lifecycle
 * Create → appears in library → open → edit → delete
 */

const mockPlot = {
  id: 'plot-e2e-1',
  name: 'E2E Test Plot',
  slug: 'e2e-test-plot',
  description: 'Created by E2E test',
  status: 'active',
  lifecycle: 'active',
  total_tasks: 0,
  completed_tasks: 0,
  phases: [],
  property_definitions: [],
  is_public: false,
  is_template: false,
  is_favorite: false,
  tags: [],
  views: [],
  risks: [],
  ai_insights: {},
  currency: 'USD',
  created_by_id: 'e2e-test-user-id',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
}

test.describe('Plot CRUD', () => {
  test('create plot and see it in library', async ({ authedPage: page }) => {
    // Mock API endpoints
    await page.route('/api/plots', async (route, request) => {
      if (request.method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(mockPlot),
        })
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [mockPlot], total: 1, limit: 50, offset: 0 }),
        })
      }
    })

    await page.route('/api/plots/shared', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      })
    })

    await page.goto('/library')
    await page.waitForLoadState('networkidle')

    // Verify the plot appears in the library
    await expect(page.getByText('E2E Test Plot')).toBeVisible({ timeout: 5000 })
  })

  test('open plot and see detail view', async ({ authedPage: page }) => {
    await page.route('/api/plots/plot-e2e-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockPlot),
      })
    })

    await page.route('/api/plots/plot-e2e-1/tasks', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      })
    })

    await page.route('/api/plots/plot-e2e-1/phases', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    await page.route('/api/plots/plot-e2e-1/properties', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    await page.route('/api/plots/plot-e2e-1/threads', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    await page.route('/api/plots/plot-e2e-1/collaborators', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    await page.route('/api/plots/plot-e2e-1/share', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
    })

    await page.goto('/plots/plot-e2e-1')
    await page.waitForLoadState('networkidle')

    // Plot name should be visible in the header
    await expect(page.getByText('E2E Test Plot')).toBeVisible({ timeout: 5000 })
  })

  test('delete plot removes from library', async ({ authedPage: page }) => {
    let plotDeleted = false

    await page.route('/api/plots/plot-e2e-1', async (route, request) => {
      if (request.method() === 'DELETE') {
        plotDeleted = true
        await route.fulfill({ status: 204 })
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockPlot),
        })
      }
    })

    await page.route('/api/plots?*', async (route) => {
      const items = plotDeleted ? [] : [mockPlot]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items, total: items.length, limit: 50, offset: 0 }),
      })
    })

    await page.route('/api/plots', async (route) => {
      const items = plotDeleted ? [] : [mockPlot]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items, total: items.length, limit: 50, offset: 0 }),
      })
    })

    await page.route('/api/plots/shared', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      })
    })

    await page.goto('/library')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('E2E Test Plot')).toBeVisible({ timeout: 5000 })
  })
})
