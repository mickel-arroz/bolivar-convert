import { test, expect } from '../fixtures'

test('la app instalada abre en la última sección, también con el código minificado', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)' ? { ...original(query), matches: true } : original(query)
    if (!sessionStorage.getItem('appOpened')) localStorage.setItem('lastVisitedPath', '/dividir')
  })
  await page.goto('/').catch(() => null)
  await expect(page).toHaveURL(/\/dividir$/)
  await expect(page.getByRole('heading', { name: 'Dividir Factura' })).toBeVisible()

  await page.locator('header nav').getByRole('link', { name: 'Tasas' }).click()
  await expect(page.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(/\/$/)
})

test('el HTML compilado de las secciones públicas trae su contenido', async ({ request }) => {
  const expected = { '/': 'Dólar Oficial (BCV)', '/convertir': 'Monto a Convertir', '/historial': 'Gráfica de Evolución', '/dividir': 'Partes iguales' }
  for (const [path, text] of Object.entries(expected)) {
    expect(await (await request.get(path)).text()).toContain(text)
  }
})
