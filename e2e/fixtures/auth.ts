import { test as base, expect } from '@playwright/test'

/**
 * Auth fixture that injects a test user's JWT token into localStorage
 * before each test, bypassing the email code flow.
 *
 * Usage:
 *   import { test, expect } from '../fixtures/auth'
 *   test('my test', async ({ authedPage }) => { ... })
 */

const TEST_USER = {
  id: 'e2e-test-user-id',
  email: 'e2e-test@example.com',
  username: 'e2e-tester',
  full_name: 'E2E Test User',
  is_active: true,
  is_verified: true,
  is_onboarded: true,
}

export const test = base.extend<{ authedPage: typeof base.prototype }>({
  authedPage: async ({ page }, use) => {
    // Inject auth tokens into localStorage before navigating
    await page.addInitScript(() => {
      // In testing mode, the backend accepts code "000000"
      // But for speed, we inject tokens directly
      localStorage.setItem('plane_access_token', 'e2e-test-token')
      localStorage.setItem('plane_refresh_token', 'e2e-test-refresh-token')
    })

    // Mock the /api/users/me endpoint to return our test user
    await page.route('/api/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(TEST_USER),
      })
    })

    await use(page)
  },
})

export { expect }

/**
 * Helper: perform a dnd-kit compatible drag from source to target.
 * dnd-kit needs intermediate mouse move steps to register the drag.
 */
export async function dndKitDrag(
  page: import('@playwright/test').Page,
  sourceLocator: import('@playwright/test').Locator,
  targetLocator: import('@playwright/test').Locator,
) {
  const sourceBox = await sourceLocator.boundingBox()
  const targetBox = await targetLocator.boundingBox()

  if (!sourceBox || !targetBox) {
    throw new Error('Could not get bounding box for drag source or target')
  }

  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height / 2,
    { steps: 10 }, // CRITICAL: dnd-kit needs intermediate moves
  )
  await page.mouse.up()
}
