import type { APIRequestContext, Page } from '@playwright/test'
import { test, expect } from '../fixtures'

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose?: string
}

interface Manifest {
  name: string
  short_name: string
  start_url: string
  icons: ManifestIcon[]
  shortcuts: { name: string; url: string; icons: ManifestIcon[] }[]
}

async function shortcut(page: Page, name: string) {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const { shortcuts }: Manifest = await (await page.request.get(href ?? '')).json()
  return shortcuts.find((item) => item.name === name)
}

/** Ancho y alto declarados en la cabecera del PNG. */
async function pngSize(request: APIRequestContext, url: string) {
  const response = await request.get(url)
  expect(response.status(), url).toBe(200)
  expect(response.headers()['content-type'], url).toBe('image/png')
  const body = await response.body()
  return `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`
}

test('la app instalada se llama «Bolívar Convert» y abre en el inicio', async ({ page, request }) => {
  await page.goto('/')
  const link = page.locator('link[rel="manifest"]')
  await expect(link).toHaveCount(1)
  const response = await request.get((await link.getAttribute('href')) ?? '')
  expect(response.status()).toBe(200)

  const manifest: Manifest = await response.json()
  expect(manifest.name).toBe('Bolívar Convert')
  expect(manifest.short_name).toBe('Bolívar Convert')
  expect(manifest.start_url).toBe('/')
})

test('los iconos PNG responden con su tamaño, incluido el adaptable', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const { icons }: Manifest = await (await request.get(href ?? '')).json()
  for (const icon of icons.filter(({ type }) => type === 'image/png')) {
    expect(await pngSize(request, icon.src)).toBe(icon.sizes)
  }
  const offered = icons.map(({ sizes, purpose = 'any' }) => `${purpose} ${sizes}`)
  expect(offered).toEqual(expect.arrayContaining(['any 192x192', 'any 512x512', 'maskable 512x512']))
})

test('el iPhone recibe su icono', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  expect(await pngSize(request, href ?? '')).toBe('180x180')
})

test('el icono ofrece «Nuevo gasto» y «Convertir», cada uno con su icono', async ({ page, request }) => {
  for (const [name, url] of [['Nuevo gasto', '/billetera?nuevo=gasto'], ['Convertir', '/convertir']]) {
    const item = await shortcut(page, name)
    expect(item?.url).toBe(url)
    const icons = item?.icons ?? []
    expect(icons.map(({ sizes, purpose = 'any' }) => `${purpose} ${sizes}`)).toEqual(['any 96x96', 'maskable 192x192'])
    for (const icon of icons) expect(await pngSize(request, icon.src)).toBe(icon.sizes)
  }
})

test('«Convertir» abre esa sección aunque la última visitada sea otra', async ({ page, context }) => {
  const url = (await shortcut(page, 'Convertir'))?.url ?? ''
  const app = await context.newPage()
  await app.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)' ? { ...original(query), matches: true } : original(query)
    localStorage.setItem('lastVisitedPath', '/historial')
  })
  await app.goto(url)
  await expect(app.getByRole('heading', { name: 'Convertir' })).toBeVisible()
  await expect(app).toHaveURL(/\/convertir$/)
})

test('sin sesión, «Nuevo gasto» pide iniciarla con la Billetera como destino', async ({ page }) => {
  await page.goto((await shortcut(page, 'Nuevo gasto'))?.url ?? '')
  await expect(page.getByLabel('Correo electrónico')).toBeVisible()
  await expect(page).toHaveURL(/\/login\?redirect=%2Fbilletera$/)
})
