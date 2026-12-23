import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { PresupuestoTab } from '@/components/billetera/PresupuestoTab'
import { formatMoney as rawFormatMoney } from '@/components/billetera/format'
import type { Budget, BudgetStatusRow, Goal, GoalBalance, StatsBundle, WalletApi } from '@/hooks/useWallet'
import type { Rates } from '@/constants/rates'
import { notify } from '@/lib/notify'

/** Como lo lee `toHaveTextContent`, que convierte el espacio de no separación en uno normal. */
const formatMoney = (...args: Parameters<typeof rawFormatMoney>) =>
  rawFormatMoney(...args).replace(/ /g, ' ')

// Los diálogos hijos no son lo que se prueba aquí: se reemplazan por nada.
vi.mock('@/hooks/useAdvice', () => ({ useAdvice: () => ({ advice: { budget: '' }, loaded: true }) }))
vi.mock('@/components/billetera/AdviceCard', () => ({ AdviceCard: () => null }))
vi.mock('@/components/billetera/ConcludeMonthDialog', () => ({ ConcludeMonthDialog: () => null }))
vi.mock('@/components/billetera/BudgetTemplatesDialog', () => ({ BudgetTemplatesDialog: () => null }))
vi.mock('@/components/billetera/GoalFormDialog', () => ({ GoalFormDialog: () => null }))
vi.mock('@/components/billetera/GoalContributionDialog', () => ({ GoalContributionDialog: () => null }))
vi.mock('@/components/billetera/GoalDeleteDialog', () => ({ GoalDeleteDialog: () => null }))
vi.mock('@/components/billetera/GoalCompleteDialog', () => ({ GoalCompleteDialog: () => null }))
vi.mock('@/components/billetera/ShoppingSummaryButton', () => ({ ShoppingSummaryButton: () => null }))
vi.mock('@/components/billetera/ShoppingListFormDialog', () => ({ ShoppingListFormDialog: () => null }))
vi.mock('@/components/billetera/ShoppingListDetailDialog', () => ({ ShoppingListDetailDialog: () => null }))
vi.mock('@/components/billetera/ShoppingItemFormDialog', () => ({ ShoppingItemFormDialog: () => null }))
vi.mock('@/components/billetera/ShoppingItemDetailDialog', () => ({ ShoppingItemDetailDialog: () => null }))
vi.mock('@/components/billetera/ConfirmPurchaseDialog', () => ({ ConfirmPurchaseDialog: () => null }))

const RATES: Rates = { bcvUsd: '40', bcvEur: '45', binanceUsdAvg: '42', lastUpdate: '' }

const row = (id: string, name: string, limit: number, actual: number): BudgetStatusRow => ({
  budget: {
    id,
    templateId: 'tpl_default',
    categoryId: id,
    month: '2026-09',
    limit: String(limit),
    currency: 'VES',
  } as Budget,
  categoryName: name,
  categoryIcon: 'food',
  actual,
  limit,
  carryover: 0,
  carriedDeficit: 0,
  effectiveLimit: limit,
  ratio: limit > 0 ? actual / limit : 0,
  isOver: false,
})

function renderTab(
  rows: BudgetStatusRow[],
  budgets: Partial<Budget>[] = [],
  plans: { goals?: Goal[]; goalBalances?: GoalBalance[] } = {},
  accounts: { id: string }[] = [{ id: 'acc' }]
) {
  const wallet = {
    state: {
      shoppingLists: [],
      shoppingItems: [],
      activeBudgetTemplateId: 'tpl_default',
      budgetTemplates: [],
      displayCurrency: 'VES',
      statsRateSource: 'bcvUsd',
      categories: [{ id: 'c', name: 'Otra', kind: 'expense', icon: 'other' }],
      goals: plans.goals ?? [],
      goalContributions: [],
      concludedMonths: [],
      budgets,
      accounts,
    },
    removeBudget: vi.fn(),
    goalBalances: plans.goalBalances ?? [],
    removeGoal: vi.fn(),
    removeShoppingList: vi.fn(),
  } as unknown as WalletApi
  const stats = { budgetStatus: rows, ratesAvailable: true } as unknown as StatsBundle
  const dialogs = { openBudget: vi.fn(), openNewTransaction: vi.fn() }
  render(<PresupuestoTab wallet={wallet} stats={stats} dialogs={dialogs as never} rates={RATES} />)
  return { dialogs, wallet }
}

describe('PresupuestoTab — botón Gasto', () => {
  it('está junto a «Plantillas» y «Asignar presupuesto» y abre el diálogo en modo gasto', () => {
    const { dialogs } = renderTab([])

    const gasto = screen.getByRole('button', { name: /^Gasto$/ })
    const toolbar = screen.getByRole('button', { name: /Plantillas/ }).parentElement as HTMLElement
    expect(toolbar).toContainElement(gasto)
    expect(toolbar).toContainElement(screen.getByRole('button', { name: /Asignar presupuesto/ }))

    fireEvent.click(gasto)
    expect(dialogs.openNewTransaction).toHaveBeenCalledWith('expense')
  })

  it('sin cuentas está deshabilitado', () => {
    renderTab([], [], {}, [])

    expect(screen.getByRole('button', { name: /^Gasto$/ })).toBeDisabled()
  })
})

describe('PresupuestoTab — resumen de todos los presupuestos', () => {
  it('con un solo presupuesto no aparece', () => {
    renderTab([row('a', 'Comida', 100, 20)])

    expect(screen.queryByText('Todos los presupuestos')).not.toBeInTheDocument()
    expect(screen.getByText('Comida')).toBeInTheDocument()
  })

  const follows = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('con dos o más aparece justo debajo de los botones y antes de las tarjetas', () => {
    renderTab([row('a', 'Comida', 100, 20), row('b', 'Transporte', 50, 10)])

    const summaryCard = screen
      .getByText('Todos los presupuestos')
      .closest('[data-slot="card"]') as HTMLElement
    expect(screen.getByText('2 presupuestos')).toBeInTheDocument()

    // Debajo de los botones «Plantillas» y «Asignar presupuesto»…
    expect(follows(screen.getByRole('button', { name: /Plantillas/ }), summaryCard)).toBe(true)
    expect(follows(screen.getByRole('button', { name: /Asignar presupuesto/ }), summaryCard)).toBe(true)
    // …y antes que la tarjeta de cualquier presupuesto.
    const comida = screen.getByText('Comida').closest('[data-slot="card"]') as HTMLElement
    expect(follows(summaryCard, comida)).toBe(true)
    // A todo el ancho (el de dos tarjetas): no dentro de la cuadrícula de una columna por tarjeta.
    expect(summaryCard.closest('.grid')).toBeNull()
  })

  it('va antes del aviso de mes por concluir', () => {
    renderTab(
      [row('a', 'Comida', 100, 20), row('b', 'Transporte', 50, 10)],
      [{ templateId: 'tpl_default', month: '2026-05' }]
    )

    const summaryCard = screen
      .getByText('Todos los presupuestos')
      .closest('[data-slot="card"]') as HTMLElement
    const banner = screen.getByText(/sin concluir/)
    expect(follows(summaryCard, banner)).toBe(true)
  })
})

describe('PresupuestoTab — presupuesto con límite 0', () => {
  const card = (name: string) => screen.getByText(name).closest('[data-slot="card"]') as HTMLElement

  it('con gasto muestra la barra roja completa y cuánto se superó, sin «Cerca del límite»', () => {
    renderTab([{ ...row('a', 'Ocio', 0, 25), ratio: Infinity, isOver: true }])

    const ocio = card('Ocio')
    const bar = ocio.querySelector('.bg-destructive') as HTMLElement
    expect(bar).not.toBeNull()
    expect(bar.style.width).toBe('100%')
    expect(ocio).toHaveTextContent(`Superaste el presupuesto en ${formatMoney(25, 'VES')}`)
    expect(ocio).not.toHaveTextContent(/Cerca del límite/)
    expect(ocio).not.toHaveTextContent(/Infinity/)
  })

  it('sin gasto no muestra ningún mensaje', () => {
    renderTab([row('a', 'Ocio', 0, 0)])

    const ocio = card('Ocio')
    expect(ocio).not.toHaveTextContent(/Superaste/)
    expect(ocio).not.toHaveTextContent(/Cerca del límite/)
    expect(ocio.querySelector('.bg-destructive')).toBeNull()
  })
})

describe('PresupuestoTab — eliminar un presupuesto', () => {
  afterEach(() => vi.restoreAllMocks())

  const openConfirmation = async () => {
    const success = vi.spyOn(notify, 'success').mockImplementation(() => '')
    const { wallet } = renderTab([row('a', 'Comida', 100, 20), row('b', 'Transporte', 50, 10)])
    const transporte = screen
      .getByText('Transporte')
      .closest('[data-slot="card"]') as HTMLElement
    fireEvent.click(within(transporte).getByRole('button', { name: 'Eliminar presupuesto' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Eliminar presupuesto' })
    return { wallet, success, dialog }
  }

  it('pide confirmación diciendo cuál y todavía no lo elimina', async () => {
    const { wallet, success, dialog } = await openConfirmation()

    expect(dialog).toHaveTextContent('«Transporte»')
    expect(wallet.removeBudget).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
  })

  it('al cancelar se cierra sin cambiar nada', async () => {
    const { wallet, success, dialog } = await openConfirmation()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(wallet.removeBudget).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
  })

  it('al confirmar elimina ese presupuesto, avisa y se cierra', async () => {
    const { wallet, success, dialog } = await openConfirmation()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))

    expect(wallet.removeBudget).toHaveBeenCalledExactlyOnceWith('b')
    expect(success).toHaveBeenCalledExactlyOnceWith('Presupuesto eliminado')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})

describe('PresupuestoTab — planes de ahorro', () => {
  const plan = (id: string, name: string, target?: string): Goal => ({
    id,
    name,
    currency: 'USD',
    target,
    createdAt: '2026-09-01T00:00:00.000Z',
  })
  const saved = (goalId: string, balance: number): GoalBalance => ({ goalId, currency: 'USD', balance })

  it('la sección se titula «Planes de ahorro»', () => {
    renderTab([])

    expect(screen.getByText('Planes de ahorro')).toBeInTheDocument()
    expect(screen.queryByText(/metas? de ahorro/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nuevo plan/ })).toBeInTheDocument()
  })

  it('un plan sin Meta muestra el acumulado como los demás y «Sin meta» en lugar de la barra', () => {
    renderTab([], [], { goals: [plan('g1', 'Colchón')], goalBalances: [saved('g1', 250)] })

    const card = screen.getByText('Colchón').closest('[data-slot="card"]') as HTMLElement
    expect(card).toHaveTextContent('Sin meta')
    expect(card.querySelector('[data-testid="plan-saved"]')).toHaveTextContent(formatMoney(250, 'USD'))
    expect(card.querySelector('[data-testid="plan-progress"]')).toBeNull()
  })

  it('un plan con la Meta cumplida muestra «Meta alcanzada» y sigue ofreciendo mover dinero', () => {
    renderTab([], [], { goals: [plan('g1', 'Viaje', '100')], goalBalances: [saved('g1', 150)] })

    const card = screen.getByText('Viaje').closest('[data-slot="card"]') as HTMLElement
    expect(card).toHaveTextContent('Meta alcanzada')
    expect(screen.getByText('Meta alcanzada')).toHaveClass('text-green-600')
    expect(card.querySelector('[data-testid="plan-progress"]')).not.toBeNull()
    expect(card).toHaveTextContent('Mover dinero')
  })

  it('un plan con Meta sin cumplir no dice «Meta alcanzada» ni «Sin meta»', () => {
    renderTab([], [], { goals: [plan('g1', 'Viaje', '100')], goalBalances: [saved('g1', 40)] })

    const card = screen.getByText('Viaje').closest('[data-slot="card"]') as HTMLElement
    expect(card).not.toHaveTextContent('Meta alcanzada')
    expect(card).not.toHaveTextContent('Sin meta')
  })

  it('los planes con Meta alcanzada van al final; los demás y los sin Meta antes, por nombre', () => {
    renderTab([], [], {
      goals: [plan('g1', 'Auto', '100'), plan('g2', 'Viaje', '100'), plan('g3', 'Colchón')],
      goalBalances: [saved('g1', 100), saved('g2', 40), saved('g3', 500)],
    })

    const names = Array.from(document.querySelectorAll('[data-slot="card"] p.font-bold'), (p) => p.textContent)
    expect(names.filter((n) => ['Auto', 'Viaje', 'Colchón'].includes(n ?? ''))).toEqual([
      'Colchón',
      'Viaje',
      'Auto',
    ])
  })
})

describe('PresupuestoTab — restante de cada presupuesto', () => {
  const card = (name: string) => screen.getByText(name).closest('[data-slot="card"]') as HTMLElement

  it('con gasto, cada tarjeta muestra su restante justo después del estimado', () => {
    renderTab([row('a', 'Comida', 100, 20), { ...row('b', 'Transporte', 50, 10), carryover: 5, effectiveLimit: 55 }])

    const comida = card('Comida')
    expect(comida).toHaveTextContent(
      new RegExp(`Estimado: ${formatMoney(100, 'VES')}\s*Restante: ${formatMoney(80, 'VES')}`)
    )
    expect(card('Transporte')).toHaveTextContent(`Restante: ${formatMoney(45, 'VES')}`)
  })

  it('sin gasto no muestra el restante', () => {
    renderTab([row('a', 'Comida', 100, 0)])

    expect(card('Comida')).not.toHaveTextContent(/Restante/)
  })

  it('si el gasto iguala o supera el estimado, no muestra el restante', () => {
    renderTab([
      row('a', 'Comida', 100, 100),
      { ...row('b', 'Ocio', 30, 45), isOver: true, ratio: 1.5 },
      { ...row('c', 'Transporte', 50, 60), carryover: 20, effectiveLimit: 70 },
    ])

    expect(card('Comida')).not.toHaveTextContent(/Restante/)
    expect(card('Ocio')).not.toHaveTextContent(/Restante/)
    expect(card('Transporte')).not.toHaveTextContent(/Restante/)
  })
})
