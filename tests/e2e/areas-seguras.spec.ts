import type { Locator, Page } from '@playwright/test'
import { test, expect } from '../fixtures'

const NOTCH = 47
const GESTURES = 34

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile, 'Solo Chromium simula el notch')

async function openWithNotch(page: Page, path: string) {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { top: NOTCH, bottom: GESTURES, left: 0, right: 0 }
  })
  await page.goto(path)
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
}

const box = async (locator: Locator) => {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error('El elemento no se ve')
  return { top: rect.y, bottom: rect.y + rect.height }
}

const safeBottom = (page: Page) => (page.viewportSize()?.height ?? 0) - GESTURES

test('la cabecera y la barra inferior quedan fuera del notch y de la barra de gestos', async ({ page }) => {
  await openWithNotch(page, '/dividir')
  const header = page.locator('body > header')
  const nav = page.locator('nav.fixed')

  expect((await box(header)).top).toBeGreaterThanOrEqual(NOTCH)
  expect((await box(nav)).bottom).toBeLessThanOrEqual(safeBottom(page))
  expect((await box(page.getByRole('heading', { level: 1 }))).top).toBeGreaterThan((await box(header)).bottom)

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect((await box(header)).top).toBeGreaterThanOrEqual(NOTCH)
  expect((await box(page.getByText('Desarrollado por'))).bottom).toBeLessThan((await box(nav)).top)
})

test('el menú «Más» no queda bajo la barra de gestos', async ({ page }) => {
  await openWithNotch(page, '/')
  await page.getByRole('button', { name: 'Más' }).click()
  const menu = page.getByRole('dialog')
  await expect(menu).toBeVisible()
  const content = menu.getByText(String(new Date().getFullYear()))
  await expect.poll(async () => (await box(content)).bottom).toBeLessThanOrEqual(safeBottom(page))
})

test('un modal a pantalla completa no pone nada bajo el notch ni la barra de gestos', async ({ page }) => {
  await openWithNotch(page, '/dividir')
  await page.getByPlaceholder('Nombre de la persona…').fill('Ana')
  await page.getByRole('button', { name: 'Agregar' }).click()
  await page.getByRole('button', { name: 'Limpiar todo' }).click()
  await page.setViewportSize({ width: 393, height: 200 })
  const modal = page.getByRole('alertdialog')
  await modal.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
  expect((await box(modal.getByRole('heading'))).top).toBeGreaterThanOrEqual(NOTCH)

  await modal.evaluate((element) => element.scrollTo(0, element.scrollHeight))
  for (const button of await modal.getByRole('button').all()) {
    expect((await box(button)).bottom).toBeLessThanOrEqual(safeBottom(page))
  }
})
