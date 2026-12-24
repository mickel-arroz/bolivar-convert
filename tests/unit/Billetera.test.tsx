import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { Billetera } from '@/components/billetera'
import type { Account } from '@/hooks/useWallet'

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => nav.params }))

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
  const view = render(<Billetera />)
  await screen.findByRole('tablist', { hidden: true })
  return view
}

const plus = () => screen.getByRole('button', { name: 'Nuevo gasto' })
const quickActions = () => screen.getByRole('button', { name: 'Registrar movimiento' })

async function quickAction(name: string) {
  fireEvent.click(quickActions())
  return screen.findByRole('menuitem', { name: new RegExp(`^${name}`) })
}

/** Desmonta la app y espera a que las modales retiren sus entradas del historial. */
async function closeApp() {
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await waitFor(() => expect(window.history.state?.__modalDepth ?? 0).toBe(0))
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => localStorage.clear())
afterEach(async () => {
  await closeApp()
  vi.unstubAllGlobals()
})

describe('Billetera — registrar desde cualquier pestaña', () => {
  it.each(TABS)('el «+» abre el modal en «Gasto» en %s', async (name) => {
    await renderBilletera()
    fireEvent.click(screen.getByRole('tab', { name }))
    expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(plus())

    const dialog = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
    expect(dialog.getByRole('button', { name: 'Gasto' })).toHaveAttribute('aria-pressed', 'true')
  })

  it.each(TABS)('en %s están Gasto, Ingreso y Traspaso', async (name) => {
    await renderBilletera()
    fireEvent.click(screen.getByRole('tab', { name }))

    await quickAction('Gasto')
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Gasto/),
      expect.stringMatching(/^Ingreso/),
      expect.stringMatching(/^Traspaso/),
    ])
    for (const item of screen.getAllByRole('menuitem')) expect(item).not.toHaveAttribute('aria-disabled', 'true')
  })

  it.each(['Gasto', 'Ingreso'])('«%s» abre el modal con ese tipo', async (name) => {
    await renderBilletera()

    fireEvent.click(await quickAction(name))

    const dialog = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
    expect(dialog.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  })

  it('«Traspaso» abre el traspaso entre cuentas', async () => {
    await renderBilletera()

    fireEvent.click(await quickAction('Traspaso'))

    expect(
      await screen.findByRole('dialog', { name: 'Traspaso entre cuentas' })
    ).toBeInTheDocument()
  })

  it('sin cuentas no se puede registrar', async () => {
    await renderBilletera([])

    expect(plus()).toBeDisabled()
    expect(quickActions()).toBeDisabled()
  })

  it('con una sola cuenta solo falta el traspaso', async () => {
    await renderBilletera([accounts[0]])

    expect(plus()).toBeEnabled()
    expect(await quickAction('Traspaso')).toHaveAttribute('aria-disabled', 'true')
    for (const name of ['Gasto', 'Ingreso'])
      expect(screen.getByRole('menuitem', { name: new RegExp(`^${name}`) })).not.toHaveAttribute('aria-disabled', 'true')
  })
})

describe('Billetera — acceso directo «Nuevo gasto»', () => {
  const dialog = () => screen.queryByRole('dialog', { name: 'Nuevo movimiento' })
  const address = () => window.location.pathname + window.location.search

  /** Llega a una dirección: al abrir la app o, si ya está abierta, dentro de la misma ventana. */
  const arrive = (url: string) => {
    window.history.pushState(null, '', url)
    nav.params = new URLSearchParams(window.location.search)
  }

  beforeEach(() => arrive('/billetera'))

  it('abre el modal en «Gasto»', async () => {
    arrive('/billetera?nuevo=gasto')
    await renderBilletera()

    const modal = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
    expect(modal.getByRole('button', { name: 'Gasto' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('sin el acceso directo no abre nada', async () => {
    await renderBilletera()
    expect(dialog()).toBeNull()
  })

  it('recargar no lo reabre', async () => {
    arrive('/billetera?nuevo=gasto')
    await renderBilletera()
    await screen.findByRole('dialog', { name: 'Nuevo movimiento' })
    expect(address()).toBe('/billetera')

    await closeApp()
    arrive(address())
    await renderBilletera()
    expect(dialog()).toBeNull()
  })

  it('volver atrás lo cierra, se queda en la Billetera y no lo reabre', async () => {
    arrive('/billetera?nuevo=gasto')
    const { rerender } = await renderBilletera()
    await waitFor(() => expect(window.history.state?.__modalDepth).toBe(1))

    act(() => window.history.back())
    await waitFor(() => expect(dialog()).toBeNull())
    expect(address()).toBe('/billetera')

    nav.params = new URLSearchParams(window.location.search)
    rerender(<Billetera />)
    expect(dialog()).toBeNull()
  })

  it('con la Billetera ya abierta, cada uso del acceso directo lo abre', async () => {
    const { rerender } = await renderBilletera()

    for (let use = 0; use < 2; use++) {
      arrive('/billetera?nuevo=gasto')
      rerender(<Billetera />)
      await screen.findByRole('dialog', { name: 'Nuevo movimiento' })
      expect(address()).toBe('/billetera')

      nav.params = new URLSearchParams(window.location.search)
      rerender(<Billetera />)
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      await waitFor(() => expect(dialog()).toBeNull())
    }
  })

  it('no reemplaza el movimiento que se está escribiendo', async () => {
    const { rerender } = await renderBilletera()
    fireEvent.click(await quickAction('Ingreso'))
    const modal = within(await screen.findByRole('dialog', { name: 'Nuevo movimiento' }))
    fireEvent.change(modal.getByPlaceholderText('0,00'), { target: { value: '25' } })

    arrive('/billetera?nuevo=gasto')
    rerender(<Billetera />)

    expect(address()).toBe('/billetera')
    expect(modal.getByPlaceholderText('0,00')).toHaveValue('25')
    expect(modal.getByRole('button', { name: 'Ingreso' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('conserva otro formulario que ya estaba abierto', async () => {
    const { rerender } = await renderBilletera()
    fireEvent.click(await quickAction('Traspaso'))
    const transfer = within(await screen.findByRole('dialog', { name: 'Traspaso entre cuentas' }))
    const amount = transfer.getAllByPlaceholderText('0,00')[0]
    fireEvent.change(amount, { target: { value: '25' } })

    arrive('/billetera?nuevo=gasto')
    rerender(<Billetera />)

    await screen.findByRole('dialog', { name: 'Nuevo movimiento' })
    expect(amount).toBeInTheDocument()
    expect(amount).toHaveValue('25')
  })

  it('sin cuentas se queda en la Billetera sin modal, tampoco al crear la primera', async () => {
    arrive('/billetera?nuevo=gasto')
    await renderBilletera([])
    expect(dialog()).toBeNull()
    expect(address()).toBe('/billetera')

    fireEvent.click(await screen.findByRole('button', { name: 'Nueva cuenta' }))
    const form = within(await screen.findByRole('dialog'))
    fireEvent.change(form.getByLabelText('Nombre'), { target: { value: 'Banco' } })
    fireEvent.click(form.getByRole('button', { name: 'Crear cuenta' }))
    await waitFor(() => expect(plus()).toBeEnabled())
    expect(dialog()).toBeNull()
  })
})
