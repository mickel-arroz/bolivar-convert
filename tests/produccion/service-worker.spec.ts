import type { BrowserContext, Page } from '@playwright/test'
import { test, expect, FAKE_RATES, pretendInstalled } from '../fixtures'

const SUPABASE = 'http://127.0.0.1:59999'
const WALLET = { accounts: [{ id: 'a1', name: 'Cuenta falsa', balance: 1234 }] }

/** Abre la página y espera a que el service worker la controle. */
async function openControlled(page: Page, path = '/') {
  await page.goto(path)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
}

/** `setOffline` no alcanza a lo que pide el service worker: también se corta cada petición. */
async function goOffline(context: BrowserContext) {
  await context.setOffline(true)
  await context.route('**', (route) => route.abort('internetdisconnected'))
}

const cachedUrls = (page: Page) =>
  page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      urls.push(...(await cache.keys()).map((request) => request.url))
    }
    return urls
  })

const isCached = async (page: Page, path: string) =>
  (await cachedUrls(page)).some((url) => new URL(url).pathname === path)

const getJson = (page: Page, url: string) =>
  page.evaluate(async (target) => {
    try {
      return await (await fetch(target)).json()
    } catch {
      return 'sin red'
    }
  }, url)

const fakeWallet = (context: BrowserContext) =>
  context.route('**/api/wallet/**', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: WALLET }) : route.fallback()
  )

test('el build genera el service worker y se activa', async ({ page, request }) => {
  const response = await request.get('/sw.js')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toContain('javascript')

  await openControlled(page)
})

test('ninguna respuesta de la API ni de Supabase queda en caché', async ({ page, context }) => {
  await fakeWallet(context)
  await context.route(`${SUPABASE}/**`, (route) =>
    route.fulfill({ json: { email: 'falso@ejemplo.test' }, headers: { 'access-control-allow-origin': '*' } })
  )
  await openControlled(page)

  expect(await getJson(page, '/api/rates')).toEqual(FAKE_RATES)
  expect(await getJson(page, '/api/history?range=7d')).toHaveLength(2)
  expect(await getJson(page, '/api/wallet/state')).toEqual(WALLET)
  expect(await getJson(page, `${SUPABASE}/auth/v1/user`)).toEqual({ email: 'falso@ejemplo.test' })

  const post = page.evaluate(() => fetch('/api/wallet/sync', { method: 'POST' }))
  await expect(post).rejects.toThrow()

  await expect.poll(() => isCached(page, '/')).toBe(true)
  const leaked = (await cachedUrls(page)).filter(
    (url) => new URL(url).pathname.startsWith('/api/') || url.startsWith(SUPABASE)
  )
  expect(leaked).toEqual([])

  await goOffline(context)
  expect(await getJson(page, '/api/rates')).toBe('sin red')
  expect(await getJson(page, '/api/wallet/state')).toBe('sin red')
})

test('con red lenta la API espera la respuesta nueva', async ({ page, context }) => {
  let balance = 1
  let delay = 0
  await context.route('**/api/wallet/state', async (route) => {
    const json = { balance }
    await new Promise((resolve) => setTimeout(resolve, delay))
    await route.fulfill({ json })
  })
  await openControlled(page)
  expect(await getJson(page, '/api/wallet/state')).toEqual({ balance: 1 })

  balance = 2
  delay = 11_000
  expect(await getJson(page, '/api/wallet/state')).toEqual({ balance: 2 })
})

test('una sección visitada abre sin conexión, también si se llegó por el menú', async ({ page, context }) => {
  await openControlled(page)
  await page.locator('header nav').getByRole('link', { name: 'Dividir Factura' }).click()
  await expect(page.getByRole('heading', { name: 'Dividir Factura' })).toBeVisible()
  await expect.poll(() => isCached(page, '/dividir')).toBe(true)

  await goOffline(context)
  await page.goto('/dividir')
  await expect(page.getByRole('heading', { name: 'Dividir Factura' })).toBeVisible()
  await expect(page.getByText('Sin conexión, tasa del 23 dic')).toBeVisible()
  await page.getByText('Partes iguales').click()
  await expect(page.getByLabel('Número de personas')).toBeVisible()
})

test('sin conexión, Tasas, Convertir y Dividir Factura usan la última tasa conocida', async ({ page, context }) => {
  const notice = page.getByText('Sin conexión, tasa del 23 dic')
  await openControlled(page)
  await expect(page.getByText('Bs. 389,95')).toBeVisible()
  for (const path of ['/convertir', '/dividir']) {
    await page.goto(path)
    await expect.poll(() => isCached(page, path)).toBe(true)
  }
  await expect(notice).toHaveCount(0)

  await goOffline(context)
  await page.goto('/')
  await expect(page.getByText('Bs. 389,95')).toBeVisible()
  await expect(notice).toBeVisible()

  await page.goto('/convertir')
  await page.getByLabel('Monto a Convertir').fill('2')
  await expect(page.getByText('Bs. 779,90')).toBeVisible()
  await expect(notice).toBeVisible()

  await page.goto('/dividir')
  await page.getByText('Partes iguales').click()
  await page.getByPlaceholder('0,00').fill('38995')
  await expect(page.getByText('$ 100,00').first()).toBeVisible()
  await expect(notice).toBeVisible()

  await context.unroute('**')
  await context.setOffline(false)
  await expect(notice).toHaveCount(0)
})

test('la Billetera sin conexión no muestra datos guardados', async ({ page, context }) => {
  await fakeWallet(context)
  await openControlled(page)
  expect(await getJson(page, '/api/wallet/state')).toEqual(WALLET)
  await page.goto('/billetera')
  await expect(page).toHaveURL(/\/login/)

  await goOffline(context)
  expect(await getJson(page, '/api/wallet/state')).toBe('sin red')
  await page.goto('/billetera').catch(() => null)
  await expect(page.getByText('Cuenta falsa')).toHaveCount(0)
})

test('borra las respuestas de la API que guardó una versión anterior', async ({ page, context }) => {
  await context.route('**/sw.js', (route) => route.abort())
  await page.goto('/')
  await page.evaluate(async () => {
    await (await caches.open('apis')).put('/api/wallet/state', new Response('{}'))
    await (await caches.open('cross-origin')).put('/auth/v1/user', new Response('{}'))
  })
  await context.unroute('**/sw.js')
  await openControlled(page)
  const names = await page.evaluate(() => caches.keys())
  expect(names).not.toContain('apis')
  expect(names).not.toContain('cross-origin')
})

test('al actualizarse renueva las páginas ya visitadas', async ({ page, context }) => {
  await context.route('**/sw.js', (route) => route.abort())
  await page.goto('/')
  await page.evaluate(async () => {
    const pages = await caches.open('pages')
    await pages.put('/historial', new Response('versión vieja', { headers: { 'content-type': 'text/html' } }))
  })
  await context.unroute('**/sw.js')
  await openControlled(page)

  await goOffline(context)
  await page.goto('/historial')
  await expect(page.locator('header nav')).toBeVisible()
  await expect(page.getByText('versión vieja')).toHaveCount(0)
})

/** Cierra la app y la vuelve a abrir instalada, desde el icono. */
async function reopenInstalled(page: Page, context: BrowserContext) {
  await page.close()
  const app = await context.newPage()
  await pretendInstalled(app)
  await app.goto('/').catch(() => null)
  return app
}

const lastSection = (page: Page) => page.evaluate(() => localStorage.getItem('lastVisitedPath'))

test('sin conexión, si la Billetera ya no está guardada, la app instalada abre en Tasas', async ({ page, context }) => {
  await context.route('**/sw.js', (route) => route.abort())
  await page.goto('/')
  await page.evaluate(async () => {
    const pages = await caches.open('pages')
    await pages.put('/', new Response('versión vieja', { headers: { 'content-type': 'text/html' } }))
    await pages.put('/billetera', new Response('versión vieja', { headers: { 'content-type': 'text/html' } }))
  })
  await context.unroute('**/sw.js')
  await openControlled(page)
  expect(await isCached(page, '/billetera')).toBe(false)
  await page.evaluate(() => localStorage.setItem('lastVisitedPath', '/billetera'))

  await goOffline(context)
  const app = await reopenInstalled(page, context)
  await expect(app.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await expect(app).toHaveURL(/\/$/)
})

test('sin conexión, una sección que solo se precargó no impide volver a abrir la app', async ({ page, context }) => {
  await openControlled(page)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(await isCached(page, '/')).toBe(true)

  await goOffline(context)
  await page.locator('header nav').getByRole('link', { name: 'Historial' }).click()
  await expect(page).toHaveURL(/\/historial$/)
  await expect.poll(() => lastSection(page)).toBe('/historial')

  const app = await reopenInstalled(page, context)
  await expect(app.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await expect(app).toHaveURL(/\/$/)
})

test('la página de inicio de sesión no se guarda como si fuera la Billetera', async ({ page, context }) => {
  await openControlled(page)
  await page.goto('/billetera')
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/')
  await expect.poll(() => isCached(page, '/')).toBe(true)

  await goOffline(context)
  await page.goto('/billetera').catch(() => null)
  await expect(page.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await expect(page.getByLabel('Correo electrónico')).toHaveCount(0)
})
