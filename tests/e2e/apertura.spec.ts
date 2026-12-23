import type { Page } from '@playwright/test'
import { test, expect } from '../fixtures'

const SECTIONS = [
  { path: '/', content: ['El valor del Bolívar', 'Dólar Oficial (BCV)', 'Euro Oficial (BCV)'] },
  { path: '/convertir', content: ['Calculadora Dinámica', 'Monto a Convertir', 'Binance P2P'] },
  { path: '/historial', content: ['Historial de Tasas', 'Gráfica de Evolución'] },
  { path: '/dividir', content: ['Dividir Factura', 'Moneda de la cuenta', 'Partes iguales'] }
]

/** Preferencias distintas de las de fábrica en todo lo que la app lee del dispositivo. */
const SAVED = {
  theme: 'light',
  bolivar_nav_order_v1: JSON.stringify(['/billetera', '/dividir', '/historial', '/convertir', '/']),
  bolivar_convert_prefs: JSON.stringify({ amount: '250', currency: 'EUR', customRate: '600' }),
  bolivar_history_prefs: JSON.stringify({ range: '30d', activeLines: ['bcvEur'] }),
  bolivar_comparison_pref_v2: JSON.stringify({ rate1: 'bcvEur', rate2: 'custom', customVal: '600' }),
  bolivar_bill_splitter_v1: JSON.stringify({
    splitMode: 'equal',
    equalSplitAmount: '200',
    equalSplitPeopleCount: '4',
    people: [],
    currency: 'USD',
    ivaIncluded: true,
    tipIncluded: true,
    igtfIncluded: false,
    tipMode: 'percentage',
    tipPercentage: 10,
    customTipPercent: '',
    tipAmount: ''
  })
}

/** Lo guardado se siembra una sola vez: después manda lo que haga la app. */
const seed = (page: Page, values: Record<string, string>) =>
  page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
  }, values)

const pretendInstalled = (page: Page) =>
  page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)'
        ? Object.assign(new EventTarget(), { matches: true, media: query }) as unknown as MediaQueryList
        : original(query)
  })

const heading = (page: Page, name: string) => page.getByRole('heading', { name })

for (const { path, content } of SECTIONS) {
  test(`el HTML inicial de ${path} trae su contenido`, async ({ request }) => {
    const html = await (await request.get(path)).text()
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'))
    for (const text of content) expect(main).toContain(text)
    expect(main).not.toContain('undefined')
    expect(html).not.toContain('animate-custom-fade')
  })

  for (const online of [true, false]) {
    test(`${path} se hidrata sin errores con preferencias guardadas, ${online ? 'con' : 'sin'} conexión`, async ({
      page
    }) => {
      const problems: string[] = []
      page.on('pageerror', (error) => problems.push(error.message))
      page.on('console', (message) => {
        if (/hydrat|did not match|didn't match/i.test(message.text())) problems.push(message.text())
      })
      await seed(page, SAVED)
      if (!online) {
        await page.addInitScript(() =>
          Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false })
        )
      }
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(/light/)
      if (online) await expect(page.getByText('Modo offline')).toHaveCount(0)
      else await expect(page.getByText('Modo offline')).toBeVisible()
      await expect.poll(() => page.evaluate(() => localStorage.getItem('lastVisitedPath'))).toBe(path)
      expect(problems).toEqual([])
    })
  }
}

test('abrir una dirección concreta la respeta aunque la última sección sea otra', async ({ page }) => {
  await pretendInstalled(page)
  await seed(page, { lastVisitedPath: '/historial' })
  await page.goto('/convertir')
  await expect(heading(page, 'Calculadora Dinámica')).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lastVisitedPath'))).toBe('/convertir')
  await expect(page).toHaveURL(/\/convertir$/)
})

test('en el navegador, la dirección de inicio muestra Tasas', async ({ page }) => {
  await seed(page, { lastVisitedPath: '/convertir' })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lastVisitedPath'))).toBe('/')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('389,95')).toBeVisible()
})

test('la app instalada abre en la última sección y luego deja ir a Tasas', async ({ page, isMobile }) => {
  await pretendInstalled(page)
  await seed(page, { lastVisitedPath: '/convertir' })
  await page.goto('/').catch(() => null)
  await expect(page).toHaveURL(/\/convertir$/)
  await expect(heading(page, 'Calculadora Dinámica')).toBeVisible()

  await page.locator(isMobile ? 'nav.fixed' : 'header nav').getByRole('link', { name: 'Tasas' }).click()
  await expect(page.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(/\/$/)
})

test('sin sesión y con la Billetera como última sección, el primer toque en Tasas lleva a Tasas', async ({
  page,
  isMobile
}) => {
  await pretendInstalled(page)
  await seed(page, { lastVisitedPath: '/billetera' })
  await page.goto('/').catch(() => null)
  await expect(page).toHaveURL(/\/login/)
  await page.locator(isMobile ? 'nav.fixed' : 'header nav').getByRole('link', { name: 'Tasas' }).click()
  await expect(page.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})

const FLICKER_CASES = [
  { path: '/convertir', selector: '#amount-input', saved: '250' },
  { path: '/convertir', selector: '#custom-rate-input', saved: '600' },
  { path: '/convertir', selector: 'button[aria-pressed="true"]', saved: 'EUR' },
  { path: '/convertir', selector: 'label[for="custom-rate-input"] span', saved: 'EUR' },
  { path: '/dividir', selector: 'button[id*="-mode-"][class*="shadow-sm"]', saved: 'Partes iguales' },
  { path: '/', selector: 'nav.fixed a', saved: 'Billetera', onlyMobile: true }
]

for (const { path, selector, saved, onlyMobile } of FLICKER_CASES) {
  test(`${path} no muestra lo de fábrica antes que lo guardado (${saved}, ${selector})`, async ({ page, isMobile }) => {
    test.skip(!!onlyMobile && !isMobile, 'La barra inferior es solo del teléfono')
    await seed(page, SAVED)
    await page.addInitScript((target) => {
      const seen: string[] = []
      Object.assign(window, { seen })
      const sample = () => {
        const element = document.querySelector<HTMLElement>(target)
        if (element) {
          const { color, visibility } = getComputedStyle(element)
          const transparent = /, 0\)|\/ 0\)|transparent/.test(color)
          const text = element instanceof HTMLInputElement ? element.value : element.textContent
          if (!transparent && visibility === 'visible' && text && seen.at(-1) !== text) seen.push(text)
        }
        requestAnimationFrame(sample)
      }
      sample()
    }, selector)
    await page.goto(path)
    const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
    await expect.poll(async () => (await seen()).at(-1)).toBe(saved)
    expect(await seen()).toEqual([saved])
  })
}
