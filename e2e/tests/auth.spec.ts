import { test, expect } from '@playwright/test'

/**
 * E2E: Authentication flow
 * Tests the passwordless login journey (email → code → redirect).
 */

test.describe('Authentication', () => {
  test('shows login page for unauthenticated users', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByPlaceholder(/email/i)).toBeVisible()
  })

  test('redirects unauthenticated users from /library to /login', async ({ page }) => {
    await page.goto('/library')
    await page.waitForURL(/\/login/)
    expect(page.url()).toContain('/login')
  })

  test('login flow: email → code → redirect to library', async ({ page }) => {
    // Mock the auth endpoints
    await page.route('/api/auth/send-code', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Code sent', email: 'test@example.com', expires_in: 300 }),
      })
    })

    await page.route('/api/auth/verify-code', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          token_type: 'bearer',
          is_new_user: false,
          resolved_invites: [],
        }),
      })
    })

    await page.route('/api/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'user-1',
          email: 'test@example.com',
          username: 'testuser',
          full_name: 'Test User',
          is_active: true,
          is_verified: true,
          is_onboarded: true,
        }),
      })
    })

    // Mock plots endpoint for library page
    await page.route('/api/plots?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, limit: 50, offset: 0 }),
      })
    })

    await page.goto('/login')

    // Enter email
    const emailInput = page.getByPlaceholder(/email/i)
    await emailInput.fill('test@example.com')
    await emailInput.press('Enter')

    // Wait for code input to appear, then enter code
    const codeInput = page.getByPlaceholder(/code/i).or(page.locator('input[type="text"]').first())
    await codeInput.waitFor({ timeout: 5000 })
    await codeInput.fill('000000')
    await codeInput.press('Enter')

    // Should redirect to library after login
    await page.waitForURL(/\/(library|new)/, { timeout: 10000 })
  })
})
