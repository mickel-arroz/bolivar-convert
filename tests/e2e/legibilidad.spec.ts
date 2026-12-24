import type { BrowserContext, Page } from '@playwright/test'
import { test, expect, FAKE_RATES } from '../fixtures'
import { expectLegible, PHONE_WIDTHS } from '../legibilidad'

interface Screen {
  name: string
  open: (page: Page, context: BrowserContext) => Promise<void>
  widths?: number[]
  phoneOnly?: boolean
}

const store = (page: Page, key: string, value: unknown) =>
  page.addInitScript(([key, value]) => localStorage.setItem(key, value), [key, JSON.stringify(value)] as const)

async function openBill(page: Page, state: object = {}) {
  await store(page, 'bolivar_bill_splitter_v1', {
    currency: 'USD',
    splitMode: 'itemized',
    people: [
      {
        id: 'ana',
        name: 'Ana',
        items: [
          { id: 'uno', title: 'Pizza', amount: '123456789.5' },
          { id: 'dos', title: '', amount: '20' }
        ]
      },
      { id: 'luis', name: 'Luis Alberto Rodríguez', items: [] }
    ],
    ivaIncluded: false,
    tipIncluded: false,
    igtfIncluded: true,
    tipMode: 'percentage',
    tipPercentage: 10,
    customTipPercent: '',
    tipAmount: '',
    equalSplitAmount: '',
    equalSplitPeopleCount: '',
    ...state
  })
  await page.goto('/dividir')
  await expect(page.getByText('Gran Total')).toBeVisible()
}

async function pointAtChart(page: Page) {
  await page.goto('/historial')
  await expect(page.locator('.recharts-line')).toHaveCount(1)
  const chart = (await page.locator('.recharts-surface').first().boundingBox())!
  const point = { x: chart.x + chart.width * 0.7, y: chart.y + chart.height / 2 }
  await page.mouse.move(point.x - 5, point.y)
  await page.mouse.move(point.x, point.y)
  return point
}

const goOffline = async (page: Page, context: BrowserContext, path: string, notice: string) => {
  await page.goto(path)
  await expect(page.getByText(/^Tasas del/)).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText(notice)).toBeVisible()
}

const OFFLINE_RATE = 'Sin conexión, tasa del 23 dic'

const SCREENS: Screen[] = [
  {
    name: 'Tasas',
    open: async (page) => {
      await page.goto('/')
      await expect(page.getByText('Bs. 389,95')).toBeVisible()
      await expect(page.getByText('Comparativa')).toBeVisible()
    }
  },
  {
    name: 'la explicación de la tasa de Binance',
    open: async (page) => {
      await page.goto('/')
      // El aviso se cierra al desplazar la página: la tarjeta tiene que estar a la vista antes del hover.
      await page.getByText('Mediana de Binance P2P').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await expect(async () => {
        await page.mouse.move(0, 0)
        await page.getByText('Mediana de Binance P2P').hover()
        await page.waitForTimeout(300)
        await expect(page.getByText('calculado por la')).toBeVisible({ timeout: 500 })
      }).toPass()
    }
  },
  {
    name: 'el selector de la Comparativa',
    open: async (page) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Binance', exact: true }).click()
      await expect(page.getByRole('menuitemradio').first()).toBeVisible()
    }
  },
  {
    name: 'la tasa personalizada de la Comparativa',
    open: async (page) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Binance', exact: true }).click()
      const customRate = page.getByPlaceholder('0,00')
      await expect(async () => {
        await page.getByRole('menuitem', { name: 'Personalizado' }).click()
        await expect(customRate).toBeVisible({ timeout: 1000 })
      }).toPass()
      await customRate.fill('100+20')
    }
  },
  {
    name: 'Tasas sin datos',
    open: async (page) => {
      await page.route('**/api/rates', (route) => route.fulfill({ status: 503, json: {} }))
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Reintentar actualización' })).toBeVisible()
    }
  },
  {
    name: 'Tasas cuando falla el servicio',
    open: async (page) => {
      await store(page, 'bolivar_convert_last_known_rates', FAKE_RATES)
      await page.route('**/api/rates', (route) => route.fulfill({ status: 503, json: {} }))
      await page.goto('/')
      await expect(page.getByText('No se pudo actualizar, tasa del 23 dic')).toBeVisible()
    }
  },
  { name: 'Tasas sin conexión', open: (page, context) => goOffline(page, context, '/', OFFLINE_RATE) },
  {
    name: 'Convertir',
    open: async (page) => {
      await page.goto('/convertir')
      await expect(page.getByText('Bs. 389,95').first()).toBeVisible()
    }
  },
  {
    name: 'Convertir con bolívares y una operación',
    open: async (page) => {
      await page.goto('/convertir')
      await page.getByRole('button', { name: 'VES' }).click()
      await page.getByLabel('Monto a Convertir').fill('1500000000*3')
      await page.getByLabel(/Tasa Personalizada/).fill('400+5')
      await expect(page.getByText('BCV', { exact: false }).first()).toBeVisible()
    }
  },
  { name: 'Convertir sin conexión', open: (page, context) => goOffline(page, context, '/convertir', OFFLINE_RATE) },
  {
    name: 'Historial',
    open: async (page) => {
      await store(page, 'bolivar_history_prefs', { range: '7d', activeLines: ['bcvUsd', 'bcvEur', 'binanceUsdAvg'] })
      await page.goto('/historial')
      await expect(page.locator('.recharts-line')).toHaveCount(3)
    }
  },
  {
    name: 'Historial con una fecha elegida',
    open: async (page) => {
      const { x, y } = await pointAtChart(page)
      await page.mouse.click(x, y)
      await page.mouse.move(0, 0)
      await expect(page.getByRole('button', { name: 'Restablecer' })).toBeVisible()
    }
  },
  {
    name: 'el detalle de un día en la gráfica',
    widths: [],
    open: async (page) => {
      await pointAtChart(page)
      await expect(page.locator('.recharts-tooltip-wrapper')).toContainText('389,95')
    }
  },
  { name: 'Historial sin conexión', open: (page, context) => goOffline(page, context, '/historial', 'Modo offline') },
  {
    name: 'Dividir Factura vacía',
    open: async (page) => {
      await page.goto('/dividir')
      await expect(page.getByText('Comienza agregando')).toBeVisible()
    }
  },
  { name: 'Dividir Factura con personas', open: (page) => openBill(page, { tipPercentage: 'custom', customTipPercent: '12' }) },
  { name: 'Dividir Factura en bolívares', open: (page) => openBill(page, { currency: 'VES' }) },
  {
    name: 'Dividir Factura en partes iguales',
    open: (page) =>
      openBill(page, {
        splitMode: 'equal',
        equalSplitAmount: '1234567.89',
        equalSplitPeopleCount: '4',
        currency: 'EUR',
        tipMode: 'amount',
        tipAmount: '5'
      })
  },
  {
    name: 'Dividir Factura sin conexión',
    open: async (page, context) => {
      await openBill(page)
      await context.setOffline(true)
      await expect(page.getByText(OFFLINE_RATE)).toBeVisible()
    }
  },
  {
    name: 'la confirmación de limpiar la cuenta',
    open: async (page) => {
      await openBill(page)
      await page.getByRole('button', { name: 'Limpiar todo' }).click()
      await expect(page.getByRole('alertdialog')).toBeVisible()
    }
  },
  {
    name: 'la confirmación de eliminar a una persona',
    open: async (page) => {
      await openBill(page)
      await page.getByRole('button', { name: 'Eliminar a Ana' }).click()
      await expect(page.getByRole('alertdialog')).toBeVisible()
    }
  },
  {
    name: 'el inicio de sesión con un error',
    open: async (page) => {
      await page.goto('/login?error=1')
      await expect(page.getByText('No se pudo completar')).toBeVisible()
    }
  },
  {
    name: 'el registro',
    open: async (page) => {
      await page.goto('/register')
      await expect(page.getByRole('button', { name: 'Registrarme' })).toBeVisible()
    }
  },
  {
    name: 'la página 404',
    open: async (page) => {
      await page.goto('/no-existe')
      await expect(page.getByText('Página no encontrada')).toBeVisible()
    }
  },
  {
    name: 'el menú «Más»',
    phoneOnly: true,
    widths: PHONE_WIDTHS,
    open: async (page) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Más' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
    }
  }
]

for (const { name, open, widths, phoneOnly } of SCREENS) {
  test(`se lee y se toca bien: ${name}`, async ({ page, context, isMobile, browserName }) => {
    if (phoneOnly && !isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await open(page, context)
    await expectLegible(page, { isMobile, browserName, widths, reopen: () => open(page, context) })
  })
}
