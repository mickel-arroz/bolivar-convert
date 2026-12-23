import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { Billetera } from '@/components/billetera'
import type { Account } from '@/hooks/useWallet'

const accounts = [
  { id: 'a1', name: 'Banco', currency: 'VES', icon: 'wallet', openingBalance: '100' },
  { id: 'a2', name: 'Efectivo', currency: 'VES', icon: 'wallet', openingBalance: '50' },
] as Account[]

const TABS = ['Resumen', 'Estadísticas', 'Presupuestos']

function fakeResponse(url: string, list: Account[]) {
  if (url === '/api/wallet/state') return { accounts: list }
  if (url === '/api/wallet/accounts')
    return {
      accounts: list,
      funds: [],
      totalsByCurrency: { VES: 0, USD: 0, EUR: 0 },
      inGoalsByCurrency: { VES: 0, USD: 0, EUR: 0 },
    }
  if (url.startsWith('/api/wallet/movements'))
    return { items: [], page: 1, pageSize: 10, total: 0, totalPages: 1 }
  if (url === '/api/rates')
    return { bcvUsd: 40, bcvEur: 45, binanceUsdAvg: 42, lastUpdate: '2026-12-23T12:00:00.000Z' }
  return null
}

async function renderBilletera(list: Account[] = accounts) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = fakeResponse(url, list)
      return body ? Response.json(body) : new Response('{}', { status: 503 })
    })
  )
  render(<Billetera />)
  await screen.findByRole('tablist')
}

const plus = () => screen.getByRole('button', { name: 'Nuevo gasto' })
const quickActions = () => within(screen.getByRole('group', { name: 'Registrar movimiento' }))

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('Billetera — registrar desde cualquier pestaña', () => {
  it('el «+» abre el modal en «Gasto» en las tres pestañas', async () => {
    await renderBilletera()

    for (const name of TABS) {
      fireEvent.click(screen.getByRole('tab', { name }))
      fireEvent.click(plus())
      const dialog = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
      expect(dialog.getByRole('button', { name: 'Gasto' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
  })
  it('los botones de arriba abren gasto, ingreso y traspaso en las tres pestañas', async () => {
    await renderBilletera()

    for (const name of TABS) {
      fireEvent.click(screen.getByRole('tab', { name }))
      for (const type of ['Gasto', 'Ingreso']) {
        fireEvent.click(quickActions().getByRole('button', { name: type }))
        const dialog = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
        expect(dialog.getByRole('button', { name: type })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      }
      fireEvent.click(quickActions().getByRole('button', { name: 'Traspaso' }))
      const transfer = await screen.findByRole('dialog', { name: 'Traspaso entre cuentas' })
      fireEvent.click(within(transfer).getByRole('button', { name: 'Cancelar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
  })
  it('sin cuentas, todos quedan deshabilitados', async () => {
    await renderBilletera([])

    expect(plus()).toBeDisabled()
    for (const name of ['Gasto', 'Ingreso', 'Traspaso'])
      expect(quickActions().getByRole('button', { name })).toBeDisabled()
  })

  it('con una sola cuenta solo falta el traspaso', async () => {
    await renderBilletera([accounts[0]])

    expect(plus()).toBeEnabled()
    expect(quickActions().getByRole('button', { name: 'Gasto' })).toBeEnabled()
    expect(quickActions().getByRole('button', { name: 'Ingreso' })).toBeEnabled()
    expect(quickActions().getByRole('button', { name: 'Traspaso' })).toBeDisabled()
  })
})
