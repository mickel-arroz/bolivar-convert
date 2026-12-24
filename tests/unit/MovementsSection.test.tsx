import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { Billetera } from '@/components/billetera'
import { buildFeed } from '@/lib/wallet/compute'
import { buildGoalMovements } from '@/lib/wallet/goalMovements'
import type { Transaction, WalletState } from '@/hooks/useWallet'

const createdAt = '2026-10-01T12:00:00.000Z'

const expense: Transaction = {
  id: 't1',
  type: 'expense',
  accountId: 'a1',
  categoryId: 'c_food',
  amount: '100',
  commission: '2',
  commissionType: 'percent',
  note: 'Mercado\nPan y queso',
  date: '2026-10-05',
  createdAt,
}

const wallet = {
  accounts: [
    { id: 'a1', name: 'Banco', currency: 'VES', icon: 'bank', openingBalance: '10000', createdAt },
    { id: 'a2', name: 'Zelle', currency: 'USD', icon: 'wallet', openingBalance: '500', createdAt },
  ],
  categories: [
    { id: 'c_food', name: 'Panadería', kind: 'expense', icon: 'food' },
    { id: 'c_car', name: 'Gasolina', kind: 'expense', icon: 'transport' },
    { id: 'c_pay', name: 'Quincena', kind: 'income', icon: 'salary' },
  ],
  transactions: [
    expense,
    { id: 't2', type: 'income', accountId: 'a1', categoryId: 'c_pay', amount: '900', date: '2026-10-05', createdAt },
  ],
  transfers: [
    {
      id: 'tr1',
      fromAccountId: 'a1',
      toAccountId: 'a2',
      fromAmount: '400',
      toAmount: '10',
      rate: { source: 'bcvUsd', value: '40' },
      commission: '5',
      commissionType: 'fixed',
      note: 'Cambio\nde octubre',
      date: '2026-10-04',
      createdAt,
    },
  ],
  goals: [
    { id: 'g1', name: 'Viaje', currency: 'VES', createdAt },
    { id: 'g2', name: 'Moto', currency: 'VES', createdAt },
    { id: 'g3', name: 'Nevera', currency: 'VES', target: '50', completedAt: '2026-10-03', createdAt },
  ],
  goalContributions: [
    { id: 'in', goalId: 'g1', accountId: 'a1', amount: '300', note: 'Primer\naporte', date: '2026-10-03', createdAt },
    { id: 'out', goalId: 'g1', accountId: 'a1', amount: '-20', date: '2026-10-02', createdAt },
    { id: 'mv-a', movementId: 'mv', goalId: 'g1', accountId: 'a1', amount: '-30', date: '2026-10-01', createdAt },
    { id: 'mv-b', movementId: 'mv', goalId: 'g2', accountId: 'a1', amount: '30', date: '2026-10-01', createdAt },
    { id: 'lk-a', movementId: 'lk', goalId: 'g1', accountId: 'a1', amount: '-50', date: '2026-09-30', createdAt },
    { id: 'lk-b', movementId: 'lk', goalId: 'g3', accountId: 'a1', amount: '50', date: '2026-09-30', createdAt },
  ],
  budgetTemplates: [
    { id: 'p1', name: 'Normal', createdAt },
    { id: 'p2', name: 'Vacaciones', createdAt },
  ],
  budgetTransfers: [
    {
      id: 'bt1',
      month: '2026-09',
      fromTemplateId: 'p1',
      fromCategoryId: 'c_food',
      toTemplateId: 'p2',
      toCategoryId: 'c_car',
      extra: '80',
      spent: '25',
      currency: 'VES',
      date: '2026-09-29',
      createdAt,
    },
  ],
} as unknown as WalletState

function movementsPage(state: WalletState, page: number) {
  const feed = buildFeed(
    state.transactions,
    state.transfers,
    state.budgetTransfers,
    buildGoalMovements(state.goals, state.goalContributions)
  )
  return {
    items: feed.slice((page - 1) * 10, page * 10),
    page,
    pageSize: 10,
    total: feed.length,
    totalPages: Math.max(1, Math.ceil(feed.length / 10)),
  }
}

const synced: string[] = []

async function renderMovements(state: WalletState = wallet) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://x')
      if (init?.method === 'POST') {
        synced.push(String(init.body))
        return Response.json({ ok: true })
      }
      if (url.pathname === '/api/wallet/state') return Response.json(state)
      if (url.pathname === '/api/wallet/movements')
        return Response.json(movementsPage(state, Number(url.searchParams.get('page'))))
      if (url.pathname === '/api/wallet/accounts')
        return Response.json({
          accounts: state.accounts,
          funds: [],
          totalsByCurrency: { VES: 0, USD: 0, EUR: 0 },
          inGoalsByCurrency: { VES: 0, USD: 0, EUR: 0 },
        })
      if (url.pathname === '/api/rates')
        return Response.json({ bcvUsd: 40, bcvEur: 45, binanceUsdAvg: 42, lastUpdate: createdAt })
      return new Response('{}', { status: 503 })
    })
  )
  render(<Billetera />)
  await screen.findAllByRole('listitem')
}

const section = () => within(screen.getByRole('heading', { name: 'Movimientos' }).closest('section')!)
const row = (name: RegExp) => section().getByRole('button', { name })

async function openDetail(rowName: RegExp, title: string) {
  const trigger = row(rowName)
  act(() => trigger.focus())
  fireEvent.click(trigger)
  return within(await screen.findByRole('dialog', { name: title }))
}

const historyDepth = () => (window.history.state?.__modalDepth as number | undefined) ?? 0

beforeEach(() => {
  localStorage.clear()
  synced.length = 0
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

describe('Movimientos — agrupados por día', () => {
  it('cada día tiene su fecha como título, sin total', async () => {
    await renderMovements()

    expect(section().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      '05 oct. 2026',
      '04 oct. 2026',
      '03 oct. 2026',
      '02 oct. 2026',
      '01 oct. 2026',
      '30 sept. 2026',
      '29 sept. 2026',
    ])
    const day = within(section().getByRole('region', { name: '05 oct. 2026' }))
    expect(day.getAllByRole('listitem')).toHaveLength(2)
  })

  it('un día partido entre dos páginas repite su título', async () => {
    const transactions = Array.from({ length: 12 }, (_, i) => ({ ...expense, id: `t${i}` }))
    await renderMovements({
      ...wallet,
      transactions,
      transfers: [],
      goalContributions: [],
      budgetTransfers: [],
    })
    expect(section().getAllByRole('listitem')).toHaveLength(10)
    expect(section().getByRole('heading', { name: '05 oct. 2026' })).toBeInTheDocument()

    fireEvent.click(section().getByRole('button', { name: /Más antiguos/ }))

    await waitFor(() => expect(section().getAllByRole('listitem')).toHaveLength(2))
    expect(section().getByRole('heading', { name: '05 oct. 2026' })).toBeInTheDocument()
  })

  it('la fila no tiene lápiz ni papelera', async () => {
    await renderMovements()

    expect(section().queryByRole('button', { name: /^(Editar|Eliminar)/ })).not.toBeInTheDocument()
  })
})

const CASES = [
  { kind: 'gasto', row: /^Panadería/, title: 'Gasto', actions: ['Editar', 'Eliminar'] },
  { kind: 'ingreso', row: /Quincena/, title: 'Ingreso', actions: ['Editar', 'Eliminar'] },
  { kind: 'traspaso entre cuentas', row: /Traspaso.*Banco/, title: 'Traspaso entre cuentas', actions: ['Eliminar'] },
  { kind: 'aporte', row: /Aporte a/, title: 'Aporte a un plan', actions: ['Editar', 'Eliminar'] },
  { kind: 'retiro', row: /Retiro de/, title: 'Retiro de un plan', actions: ['Editar', 'Eliminar'] },
  { kind: 'movimiento entre planes', row: /Viaje.*Moto/, title: 'Movimiento entre planes', actions: ['Editar', 'Eliminar'] },
  { kind: 'movimiento con un plan completado', row: /Viaje.*Nevera/, title: 'Movimiento entre planes', actions: [] },
  { kind: 'traspaso entre presupuestos', row: /Traspaso a.*Gasolina/, title: 'Traspaso entre presupuestos', actions: [] },
]

describe('Movimientos — color de los montos', () => {
  it.each([
    { row: /^Panadería/, title: 'Gasto', figure: /^−/, tone: 'text-destructive' },
    { row: /Quincena/, title: 'Ingreso', figure: /^\+/, tone: 'text-green-700' },
  ])('$title: $tone en la lista y en el detalle', async ({ row: rowName, title, figure, tone }) => {
    await renderMovements()

    expect(within(row(rowName)).getByText(figure)).toHaveClass(tone)
    const detail = await openDetail(rowName, title)
    expect(detail.getByText(figure)).toHaveClass(tone)
  })
})

describe('Movimientos — acciones del detalle', () => {
  it.each(CASES)('$kind: $actions', async ({ row: rowName, title, actions }) => {
    await renderMovements()

    const detail = await openDetail(rowName, title)

    const buttons = detail.getAllByRole('button').map((b) => b.textContent?.trim())
    expect(buttons.filter((name) => name !== 'Cerrar').sort()).toEqual(actions)
  })

  it.each([
    { row: /^Panadería/, title: 'Gasto', form: 'Editar movimiento' },
    { row: /Quincena/, title: 'Ingreso', form: 'Editar movimiento' },
    { row: /Aporte a/, title: 'Aporte a un plan', form: 'Editar movimiento del plan' },
    { row: /Retiro de/, title: 'Retiro de un plan', form: 'Editar movimiento del plan' },
    { row: /Viaje.*Moto/, title: 'Movimiento entre planes', form: 'Editar movimiento del plan' },
  ])('«Editar» en $title ($row) abre el modal actual', async ({ row: rowName, title, form }) => {
    await renderMovements()
    const detail = await openDetail(rowName, title)

    fireEvent.click(detail.getByRole('button', { name: 'Editar' }))

    expect(await screen.findByRole('dialog', { name: form })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).not.toBeInTheDocument())
  })

  it('al editar un gasto llegan su monto y su categoría', async () => {
    await renderMovements()
    const detail = await openDetail(/^Panadería/, 'Gasto')

    fireEvent.click(detail.getByRole('button', { name: 'Editar' }))

    const form = within(await screen.findByRole('dialog', { name: 'Editar movimiento' }))
    expect(form.getByRole('textbox', { name: /Monto/ })).toHaveValue('100')
    expect(form.getByRole('combobox', { name: /Categoría/ })).toHaveTextContent('Panadería')
  })

  it.each([
    { row: /^Panadería/, title: 'Gasto', confirm: 'Eliminar gasto' },
    { row: /Quincena/, title: 'Ingreso', confirm: 'Eliminar ingreso' },
    { row: /Traspaso.*Banco/, title: 'Traspaso entre cuentas', confirm: 'Eliminar traspaso' },
    { row: /Aporte a/, title: 'Aporte a un plan', confirm: 'Eliminar aporte' },
    { row: /Retiro de/, title: 'Retiro de un plan', confirm: 'Eliminar retiro' },
    { row: /Viaje.*Moto/, title: 'Movimiento entre planes', confirm: 'Eliminar movimiento entre planes' },
  ])('«Eliminar» en $title ($row) pide la confirmación actual', async ({ row: rowName, title, confirm }) => {
    await renderMovements()
    const detail = await openDetail(rowName, title)

    fireEvent.click(detail.getByRole('button', { name: 'Eliminar' }))

    const dialog = within(await screen.findByRole('alertdialog', { name: confirm }))
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('nada se borra hasta confirmar', async () => {
    await renderMovements()
    const deleted = () => synced.flatMap((body) => JSON.parse(body).deletes.transactions)
    const detail = await openDetail(/^Panadería/, 'Gasto')
    fireEvent.click(detail.getByRole('button', { name: 'Eliminar' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(deleted()).toEqual([])

    fireEvent.click(dialog.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(deleted()).toEqual(['t1']))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})

describe('Movimientos — datos del detalle', () => {
  it('un gasto muestra monto, categoría, cuenta, comisión, fecha y la nota con sus saltos de línea', async () => {
    await renderMovements()
    const detail = await openDetail(/^Panadería/, 'Gasto')

    for (const text of ['−Bs. 100,00', 'Panadería', 'Banco', '2% (Bs. 2,00)', '05 oct. 2026'])
      expect(detail.getByText(text)).toBeInTheDocument()
    const note = detail.getByText(/Mercado/)
    expect(note.textContent).toBe('Mercado\nPan y queso')
    expect(note).toHaveClass('whitespace-pre-line')
  })

  it('un traspaso muestra las dos cuentas, los dos montos, la tasa, la comisión y la nota', async () => {
    await renderMovements()
    const detail = await openDetail(/Traspaso.*Banco/, 'Traspaso entre cuentas')

    for (const text of ['Banco', 'Zelle', 'Bs. 400,00', '$ 10,00', 'BCV · 40,00', 'Bs. 5,00', '04 oct. 2026'])
      expect(detail.getByText(text)).toBeInTheDocument()
    expect(detail.getByText(/Cambio/).textContent).toBe('Cambio\nde octubre')
  })

  it('un aporte muestra plan, cuenta, monto, fecha y nota', async () => {
    await renderMovements()
    const detail = await openDetail(/Aporte a/, 'Aporte a un plan')

    for (const text of ['Viaje', 'Banco', 'Bs. 300,00', '03 oct. 2026'])
      expect(detail.getByText(text)).toBeInTheDocument()
    expect(detail.getByText(/Primer/).textContent).toBe('Primer\naporte')
  })

  it('un traspaso entre presupuestos muestra categorías, plantillas, mes, extra y gasto', async () => {
    await renderMovements()
    const detail = await openDetail(/Traspaso a.*Gasolina/, 'Traspaso entre presupuestos')

    for (const text of ['Panadería · Normal', 'Gasolina · Vacaciones', '+Bs. 55,00', '+Bs. 80,00', '−Bs. 25,00', '29 sept. 2026'])
      expect(detail.getByText(text)).toBeInTheDocument()
    expect(detail.getByText('sept. 2026')).toBeInTheDocument()
  })
})

describe('Movimientos — foco y botón atrás', () => {
  afterEach(async () => {
    await waitFor(() => expect(historyDepth()).toBe(0))
  })

  it('cerrar el detalle devuelve el foco a la fila', async () => {
    await renderMovements()
    const detail = await openDetail(/^Panadería/, 'Gasto')

    fireEvent.click(detail.getByRole('button', { name: 'Cerrar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(row(/^Panadería/)).toHaveFocus())
  })

  it.each([
    { action: 'Editar', role: 'dialog', name: 'Editar movimiento' },
    { action: 'Eliminar', role: 'alertdialog', name: 'Eliminar gasto' },
  ])('tras «$action», atrás vuelve a la lista de una vez y con el foco en la fila', async ({ action, role, name }) => {
    await renderMovements()
    const detail = await openDetail(/^Panadería/, 'Gasto')
    await waitFor(() => expect(historyDepth()).toBe(1))

    fireEvent.click(detail.getByRole('button', { name: action }))
    const next = await screen.findByRole(role, { name })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Gasto' })).not.toBeInTheDocument())
    await waitFor(() => expect(next).toContainElement(document.activeElement as HTMLElement))
    expect(historyDepth()).toBe(1)

    act(() => window.history.back())

    await waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(row(/^Panadería/)).toHaveFocus())
  })
})
