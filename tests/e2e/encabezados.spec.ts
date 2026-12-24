import { test, expect } from '../fixtures'

const SECTIONS = [
  { path: '/', title: 'El valor del Bolívar, preciso y al instante.', content: 'Dólar Oficial (BCV)' },
  { path: '/convertir', title: 'Convertir', content: 'Monto a Convertir' },
  { path: '/historial', title: 'Historial de Tasas', content: 'Gráfica de Evolución' },
  { path: '/dividir', title: 'Dividir Factura', content: 'Moneda de la cuenta' }
]

const MAX_CONTENT_TOP = 340

for (const { path, title, content } of SECTIONS) {
  test(`en ${title} el contenido aparece apenas se entra`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeAttached()

    const date = page.getByText(/^Tasas del 23 dic/)
    await expect(date).toBeVisible()
    const lines = await date.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size
    })
    expect(lines).toBe(1)

    const box = await page.getByText(content, { exact: true }).first().boundingBox()
    expect(box!.y).toBeLessThan(MAX_CONTENT_TOP)
  })
}

test('sin conexión hay un solo aviso encima del contenido', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByText(/^Tasas del/)).toBeVisible()
  await context.setOffline(true)

  await expect(page.getByText('Sin conexión, tasa del 23 dic')).toBeVisible()
  await expect(page.getByText('Modo offline')).toBeHidden()
})

test('sin una tasa conocida que mostrar se avisa igual de que no hay conexión', async ({ page, context }) => {
  await page.goto('/historial')
  await expect(page.getByText(/^Tasas del/)).toBeVisible()
  await context.setOffline(true)

  await expect(page.getByText('Modo offline')).toBeVisible()
})
