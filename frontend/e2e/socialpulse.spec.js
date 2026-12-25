import { test, expect } from '@playwright/test'

test.describe('SocialPulse Public & Auth Flows', () => {
  test('landing page renders cleanly with legal links', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Your people/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Join SocialPulse free/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Privacy Policy/i })).toBeVisible()
  })

  test('registration shows live password strength meter and consent checkbox', async ({ page }) => {
    await page.goto('/register')
    await page.getByPlaceholder('At least 10 characters').fill('StrongPass#2026')
    await expect(page.getByLabel('Password strength 4 of 4')).toBeVisible()
    await expect(page.getByRole('checkbox')).toBeVisible()
  })

  test('all legal and admin login routes render without 404 or console errors', async ({ page }) => {
    const errors = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    for (const route of ['/login', '/forgot-password', '/privacy', '/terms', '/guidelines', '/support', '/grievance', '/admin/login']) {
      const response = await page.goto(route)
      expect(response?.status()).toBeLessThan(400)
    }
    expect(errors).toEqual([])
  })

  test('mobile landing header has zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(overflow).toBe(false)
  })
})
