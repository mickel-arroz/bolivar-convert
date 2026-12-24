import type { Page } from '@playwright/test'
import { test, expect } from '../fixtures'

const LIGHT = '#ffffff'
const DARK = '#0a0a0a'

const expectBarColor = async (page: Page, color: string) => {
  const meta = page.locator('meta[name="theme-color"]')
  await expect(meta).toHaveCount(1)
  await expect(meta).toHaveAttribute('content', color)
}

test('la barra del sistema sigue el tema elegido con el botón, no el del sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expectBarColor(page, DARK)

  const toggle = page.getByRole('button', { name: 'Cambiar tema' })
  await toggle.click()
  await expectBarColor(page, LIGHT)

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expectBarColor(page, LIGHT)

  await toggle.click()
  await expectBarColor(page, DARK)
})
