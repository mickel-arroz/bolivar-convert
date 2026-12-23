import { test as base, expect } from '@playwright/test'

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

/**
 * `test` con la API interna simulada: tasas e historial falsos, y toda petición a `/api/`
 * que no sea GET bloqueada. La base local es la de producción.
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
  ]
})

export { expect }
