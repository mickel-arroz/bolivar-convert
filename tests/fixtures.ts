import { test as base, expect, type Page } from '@playwright/test'

export const FAKE_RATES = {
  bcvUsd: 389.95,
  bcvEur: 457.12,
  binanceUsdAvg: 512.4,
  lastUpdate: '2026-12-23T12:00:00.000Z',
  previous: { bcvUsd: 385.1, bcvEur: 452.3, binanceUsdAvg: 508.9 }
}

const FAKE_HISTORY = [
  { date: '2026-12-22', bcvUsd: 385.1, bcvEur: 452.3, binanceUsdAvg: 508.9 },
  { date: '2026-12-23', bcvUsd: 389.95, bcvEur: 457.12, binanceUsdAvg: 512.4 }
]

/** El HTML llega dibujado del servidor: hasta que React lo hidrata, los botones se ven pero no responden. */
const waitForHydration = (page: Page) =>
  page.waitForFunction(() => {
    const button = document.querySelector('header button')
    return !button || Object.keys(button).some((key) => key.startsWith('__reactProps'))
  })

/** Simula la app instalada en las páginas que se abran después en `page`. */
export const pretendInstalled = (page: Page) =>
  page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)'
        ? Object.assign(new EventTarget(), { matches: true, media: query }) as unknown as MediaQueryList
        : original(query)
  })

/**
 * `test` con la API interna simulada: tasas e historial falsos, y toda petición a `/api/`
 * que no sea GET bloqueada. La base local es la de producción. `page.goto` espera la hidratación.
 */
export const test = base.extend<{ fakeApi: void }>({
  fakeApi: [
    async ({ context }, use) => {
      await context.route(/^https?:\/\/[^/]+\/api\//, (route) => {
        if (route.request().method() !== 'GET') return route.abort('blockedbyclient')
        const { pathname } = new URL(route.request().url())
        if (pathname === '/api/rates') return route.fulfill({ json: FAKE_RATES })
        if (pathname === '/api/history') return route.fulfill({ json: FAKE_HISTORY })
        return route.fallback()
      })
      await use()
    },
    { auto: true }
  ],
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page)
    page.goto = async (...args) => {
      const response = await goto(...args)
      await waitForHydration(page)
      return response
    }
    await provide(page)
  }
})

export { expect }
