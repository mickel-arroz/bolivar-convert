import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AmountCalculatorDialog } from '@/components/billetera/AmountCalculatorDialog'
import { Billetera } from '@/components/billetera/Billetera'
import { ConvertForm } from '@/components/convertir/ConvertForm'
import { Dashboard } from '@/components/Dashboard'
import { BillSplitter } from '@/components/dividir/BillSplitter'

vi.mock('@/hooks/useWallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useWallet')>()),
  useWallet: () => ({ isMounted: true, hasData: true, state: { accounts: [] }, computeStats: () => null }),
}))
vi.mock('@/components/billetera/MigrationPrompt', () => ({ MigrationPrompt: () => null }))
vi.mock('@/components/billetera/ResumenTab', () => ({
  ResumenTab: ({ rates }: { rates: object }) => <output>{JSON.stringify(rates)}</output>,
}))
vi.mock('@/components/billetera/AccountFormDialog', () => ({ AccountFormDialog: () => null }))
vi.mock('@/components/billetera/TransactionFormDialog', () => ({ TransactionFormDialog: () => null }))
vi.mock('@/components/billetera/TransferFormDialog', () => ({ TransferFormDialog: () => null }))
vi.mock('@/components/billetera/CategoryManagerDialog', () => ({ CategoryManagerDialog: () => null }))
vi.mock('@/components/billetera/GoalContributionDialog', () => ({ GoalContributionDialog: () => null }))
vi.mock('@/components/billetera/BudgetFormDialog', () => ({ BudgetFormDialog: () => null }))

const RATES = {
  bcvUsd: 100,
  bcvEur: 120,
  binanceUsdAvg: 150,
  lastUpdate: '2026-12-23T12:00:00-04:00',
  previous: { bcvUsd: 80, bcvEur: 110, binanceUsdAvg: 140 },
}
const NEWER = { ...RATES, bcvUsd: 200, lastUpdate: '2026-12-24T12:00:00-04:00' }

const fetchMock = vi.fn<(url: string) => Promise<Response>>()
const online = vi.spyOn(navigator, 'onLine', 'get')
const setItem = vi.spyOn(Storage.prototype, 'setItem')

const serviceUp = (rates: object = RATES) => fetchMock.mockImplementation(async () => Response.json(rates))
const serviceDown = () => fetchMock.mockImplementation(async () => new Response('{}', { status: 503 }))

async function setOnline(value: boolean) {
  online.mockReturnValue(value)
  fetchMock.mockClear()
  await act(async () => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

async function open(section: React.ReactElement) {
  cleanup()
  await act(async () => {
    render(section)
  })
}

/** El dispositivo ya recibió RATES en una visita anterior. */
async function visitedBefore(rates: object = RATES) {
  serviceUp(rates)
  await open(<Dashboard />)
  cleanup()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00-04:00') })
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  online.mockReturnValue(true)
  serviceUp()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setItem.mockReset()
})

describe('Última tasa conocida en Tasas', () => {
  it('sin conexión muestra la última tasa con su fecha', async () => {
    await visitedBefore()
    await setOnline(false)
    await open(<Dashboard />)

    expect(screen.getByText('Bs. 100,00')).toBeInTheDocument()
    expect(screen.getByText('Sin conexión, tasa del 23 dic')).toBeInTheDocument()
  })

  it('con conexión y el servicio caído también la muestra, sin decir «Sin conexión»', async () => {
    await visitedBefore()
    serviceDown()
    await open(<Dashboard />)

    expect(screen.getByText('Bs. 100,00')).toBeInTheDocument()
    expect(screen.getByText('No se pudo actualizar, tasa del 23 dic')).toBeInTheDocument()
    expect(screen.queryByText(/Sin conexión/)).not.toBeInTheDocument()
  })

  it('si la conexión se pierde con la página abierta, avisa de qué día es la tasa', async () => {
    await open(<Dashboard />)
    expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()

    await setOnline(false)

    expect(screen.getByText('Bs. 100,00')).toBeInTheDocument()
    expect(screen.getByText('Sin conexión, tasa del 23 dic')).toBeInTheDocument()
  })

  it('al volver la conexión la sustituye por la actual', async () => {
    await visitedBefore()
    await setOnline(false)
    await open(<Dashboard />)

    serviceUp(NEWER)
    await setOnline(true)

    expect(screen.getByText('Bs. 200,00')).toBeInTheDocument()
    expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()

    await setOnline(false)
    expect(screen.getByText('Sin conexión, tasa del 24 dic')).toBeInTheDocument()
  })

  it('mientras se reintenta no la presenta como actual', async () => {
    await visitedBefore()
    serviceDown()
    await open(<Dashboard />)

    fetchMock.mockImplementation(() => new Promise(() => {}))
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar actualización' }))

    expect(screen.getByText('Actualizando, tasa del 23 dic')).toBeInTheDocument()
    expect(screen.queryByText(/Última actualización/)).not.toBeInTheDocument()
  })

  it('no caduca: de otro año, muestra también el año', async () => {
    await visitedBefore({ ...RATES, lastUpdate: '2025-01-05' })
    await setOnline(false)
    await open(<Dashboard />)

    expect(screen.getByText('Sin conexión, tasa del 5 ene 2025')).toBeInTheDocument()
  })

  it('sin ninguna guardada, o con una ilegible, mantiene el aviso de siempre', async () => {
    for (const damaged of [false, true]) {
      if (damaged) {
        await visitedBefore()
        for (const key of Object.keys(localStorage)) localStorage.setItem(key, '{"bcvUsd":')
      }
      serviceDown()
      await open(<Dashboard />)

      expect(screen.getByRole('button', { name: 'Reintentar actualización' })).toBeInTheDocument()
      expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()
      expect(screen.queryByText('Bs. 100,00')).not.toBeInTheDocument()
    }
  })

  it('si el dispositivo no permite guardar, la tasa actual se muestra igual', async () => {
    setItem.mockImplementation((key) => {
      if (key.includes('last_known')) throw new Error('QuotaExceededError')
    })
    await open(<Dashboard />)

    expect(screen.getByText('Bs. 100,00')).toBeInTheDocument()
    expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()
  })
})

describe.each([
  ['sin conexión', () => setOnline(false), 'Sin conexión, tasa del 23 dic'],
  ['con el servicio caído', async () => serviceDown(), 'No se pudo actualizar, tasa del 23 dic'],
])('Última tasa conocida %s', (_, fail, notice) => {
  beforeEach(async () => {
    await visitedBefore()
    await fail()
  })

  it('Convertir calcula con ella y muestra su fecha', async () => {
    await open(<ConvertForm />)
    fireEvent.change(screen.getByLabelText(/Monto a Convertir/i), { target: { value: '3' } })

    expect(screen.getByText('Bs. 300,00')).toBeInTheDocument()
    expect(screen.getByText(notice)).toBeInTheDocument()
  })

  it('Dividir Factura calcula con ella, muestra su fecha y la incluye al copiar', async () => {
    const writeText = vi.fn(async (text: string) => void text)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await open(<BillSplitter />)
    fireEvent.click(screen.getByText('Partes iguales'))
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '1200' } })

    expect(screen.getAllByText(/\$\s12,00/).length).toBeGreaterThan(0)
    expect(screen.getByText(notice)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copiar resumen completo' }))
    expect(writeText.mock.calls[0][0]).toContain('Tasa   : 23 dic')
  })

  it('la Billetera nunca la usa', async () => {
    await open(<Billetera />)

    expect(screen.getByRole('status').textContent).toBe('{"lastUpdate":"---"}')
    expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()
  })

  it('la calculadora de montos de la Billetera nunca la usa', async () => {
    await open(
      <AmountCalculatorDialog open onOpenChange={() => {}} accountCurrency="VES" onPick={() => {}} />
    )

    expect(screen.getAllByText('Sin tasa')).toHaveLength(3)
    expect(screen.queryByText(/tasa del/)).not.toBeInTheDocument()
  })
})
