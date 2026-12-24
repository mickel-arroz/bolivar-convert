import type { Locator, Page } from '@playwright/test'
import { test, expect, FAKE_RATES } from '../fixtures'

const WIDTHS = [320, 360, 1366]

/** Cómo se dibuja cada cifra: letra, ancho y número de líneas. */
const measure = (figures: Locator) =>
  figures.evaluateAll((elements) =>
    elements.map((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size
      return { size: getComputedStyle(element).fontSize, width: range.getBoundingClientRect().width, lines }
    })
  )

/** Todas las cifras de una sección, en una línea y con la misma letra, en teléfono y laptop. */
async function expectSameSize(page: Page, figures: Locator, count: number) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 })
    await expect(figures).toHaveCount(count)
    const drawn = await measure(figures)
    expect(drawn.map(({ lines }) => lines), `${width} px`).toEqual(Array(count).fill(1))
    expect(new Set(drawn.map(({ size }) => size)).size, `${width} px`).toBe(1)
  }
}

test('en Tasas las cifras se alinean entre sí, también con tasas de miles', async ({ page }) => {
  await page.route('**/api/rates', (route) =>
    route.fulfill({ json: { ...FAKE_RATES, bcvUsd: 1111.11, bcvEur: 1888.88, binanceUsdAvg: 1777.77 } })
  )
  await page.goto('/')
  const figures = page.getByText(/^Bs\.\s1\.\d{3},\d{2}$/)
  await expectSameSize(page, figures, 3)

  const widths = (await measure(figures)).map(({ width }) => width)
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)
})
