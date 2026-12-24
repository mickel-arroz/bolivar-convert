import type { APIRequestContext } from '@playwright/test'
import { test, expect } from '../fixtures'

interface Manifest {
  name: string
  short_name: string
  start_url: string
  icons: { src: string; sizes: string; type: string; purpose?: string }[]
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
