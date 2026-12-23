/* eslint-disable @typescript-eslint/no-explicit-any */
import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useWallet, convertTransferAmount, DEFAULT_BUDGET_TEMPLATE_ID } from '@/hooks/useWallet'
import { Rates } from '@/constants/rates'
import type { MonthCloseAllocation } from '@/lib/wallet/monthClose'

/** El cierre de siempre: todo el sobrante o déficit de cada categoría a sí misma. */
const carryTo = (carryovers: Record<string, number>): MonthCloseAllocation[] =>
  Object.entries(carryovers).map(([categoryId, amount]) => ({
    fromCategoryId: categoryId,
    destination: { kind: 'category', categoryId },
    amount,
  }))

// "Nube" simulada: el hook llama a /api/wallet/state (GET) y /api/wallet/sync (POST).
// Mockeamos fetch para probar la persistencia sin red ni Supabase real.
const cloud = vi.hoisted(() => ({ store: {} as Record<string, any> }))

const ENTITY_KEYS = [
  'accounts',
  'categories',
  'goals',
  'transactions',
  'transfers',
  'budgets',
  'budgetTemplates',
  'budgetTransfers',
  'goalContributions',
  'shoppingLists',
  'shoppingItems',
] as const

// Réplica mínima de applyWalletDelta (servidor) sobre el store en memoria.
function applyDeltaToStore(store: Record<string, any>, delta: any) {
  for (const key of ENTITY_KEYS) {
    const byId = new Map<string, any>((store[key] ?? []).map((x: any) => [x.id, x]))
    for (const up of delta.upserts[key]) byId.set(up.id, up)
    for (const id of delta.deletes[key]) byId.delete(id)
    store[key] = Array.from(byId.values())
  }
  if (delta.prefs) {
    store.displayCurrency = delta.prefs.displayCurrency
    store.statsRateSource = delta.prefs.statsRateSource
    store.timeRange = delta.prefs.timeRange
    store.concludedMonths = delta.prefs.concludedMonths
    store.deletedDefaultCategories = delta.prefs.deletedDefaultCategories
    store.activeBudgetTemplateId = delta.prefs.activeBudgetTemplateId
    store.netWorthCurrencyOverride = delta.prefs.netWorthCurrencyOverride
  }
}

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string, opts?: { body?: string }) => {
    if (url.startsWith('/api/wallet/state')) {
      return { ok: true, status: 200, json: async () => cloud.store } as Response
    }
    if (url.startsWith('/api/wallet/sync')) {
      applyDeltaToStore(cloud.store, JSON.parse(opts?.body ?? '{}'))
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response
  })
)

const RATES: Rates = {
  bcvUsd: '40',
  bcvEur: '45',
  binanceUsdAvg: '42',
  lastUpdate: '2026-06-25',
}

// Fecha dentro del mes actual (para presupuestos y rango por defecto)
const today = new Date().toISOString().slice(0, 10)

describe('useWallet Hook', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('una categoría por defecto borrada no reaparece al recargar', async () => {
    const { result, unmount } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(result.current.state.categories.some((c) => c.id === 'cat_health')).toBe(true)

    act(() => result.current.removeCategory('cat_health'))
    expect(result.current.state.categories.some((c) => c.id === 'cat_health')).toBe(false)
    await waitFor(() =>
      expect((cloud.store.deletedDefaultCategories as string[] | undefined) ?? []).toContain(
        'cat_health'
      )
    )
    unmount()

    const { result: result2 } = renderHook(() => useWallet())
    await waitFor(() => expect(result2.current.isMounted).toBe(true))
    expect(result2.current.state.categories.some((c) => c.id === 'cat_health')).toBe(false)
    // Las demás por defecto siguen ahí.
    expect(result2.current.state.categories.some((c) => c.id === 'cat_food')).toBe(true)
  })

  it('«Compras» es una categoría del sistema: no se edita, elimina ni reasigna', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const shopping = () => result.current.state.categories.find((c) => c.id === 'cat_shopping')
    const before = shopping()
    expect(before).toBeTruthy()

    act(() => result.current.updateCategory('cat_shopping', { name: 'Otra cosa' }))
    expect(shopping()?.name).toBe(before?.name)

    act(() => result.current.removeCategory('cat_shopping'))
    expect(shopping()).toBeTruthy()

    act(() => result.current.reassignCategory('cat_shopping', 'cat_food', 'merge'))
    expect(shopping()).toBeTruthy()
    expect(result.current.state.deletedDefaultCategories).not.toContain('cat_shopping')
  })

  it('«Otros» es una categoría del sistema: no se edita, elimina ni admite presupuesto', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const other = (id: string) => result.current.state.categories.find((c) => c.id === id)

    for (const id of ['cat_other_exp', 'cat_other_inc']) {
      act(() => result.current.updateCategory(id, { name: 'Varios' }))
      expect(other(id)?.name).toBe('Otros')
      act(() => result.current.removeCategory(id))
      expect(other(id)).toBeTruthy()
      act(() => result.current.reassignCategory(id, 'cat_food', 'merge'))
      expect(other(id)).toBeTruthy()
    }

    act(() => result.current.setBudget('cat_other_exp', today.slice(0, 7), '100', 'USD'))
    expect(result.current.state.budgets.some((b) => b.categoryId === 'cat_other_exp')).toBe(false)
  })

  it('un presupuesto guardado sobre «Otros» de gasto se descarta al cargar', async () => {
    const month = today.slice(0, 7)
    cloud.store.budgets = [
      { id: 'b1', templateId: DEFAULT_BUDGET_TEMPLATE_ID, categoryId: 'cat_other_exp', month, limit: '50', currency: 'USD' },
      { id: 'b2', templateId: DEFAULT_BUDGET_TEMPLATE_ID, categoryId: 'cat_food', month, limit: '50', currency: 'USD' },
    ]
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(result.current.state.budgets.map((b) => b.id)).toEqual(['b2'])
  })

  it('una compra sin categoría sigue registrándose como «Compras»', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('L'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'X', price: '10', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        categoryId: undefined,
        cost: '10',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )
    const item = result.current.state.shoppingItems[0]
    const tx = result.current.state.transactions.find((t) => t.id === item.purchase?.transactionId)
    expect(tx?.categoryId).toBe('cat_shopping')
  })

  it('eliminar una cuenta devuelve a pendientes los productos pagados con ella', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('A', 'VES', '500'))
    act(() => result.current.addAccount('B', 'VES', '500'))
    const [a, b] = result.current.state.accounts.map((acc) => acc.id)
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    for (const title of ['DeA', 'DeB']) {
      act(() =>
        result.current.addShoppingItem({
          listId,
          title,
          price: '30',
          currency: 'VES',
          priority: 4,
          categoryId: 'cat_food',
        })
      )
    }
    const idOf = (title: string) => result.current.state.shoppingItems.find((i) => i.title === title)!.id
    for (const [title, accountId] of [
      ['DeA', a],
      ['DeB', b],
    ]) {
      act(() =>
        result.current.confirmPurchase({
          itemId: idOf(title),
          accountId,
          cost: '30',
          rateSource: 'custom',
          rateValue: 0,
          date: today,
        })
      )
    }

    act(() => void result.current.removeAccount(a))

    const deA = result.current.state.shoppingItems.find((i) => i.title === 'DeA')!
    const deB = result.current.state.shoppingItems.find((i) => i.title === 'DeB')!
    // El pagado con la cuenta borrada vuelve a pendiente, conservando su categoría.
    expect(deA.purchased).toBe(false)
    expect(deA.purchase).toBeUndefined()
    expect(deA.categoryId).toBe('cat_food')
    // El pagado con otra cuenta no se toca, ni su gasto.
    expect(deB.purchased).toBe(true)
    expect(result.current.state.transactions).toHaveLength(1)
    expect(result.current.accountFunds.find((f) => f.accountId === b)?.balance).toBe(470)
  })

  it('eliminar una cuenta deshace sus traspasos y cambia el saldo de la otra cuenta', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('A', 'VES', '100'))
    act(() => result.current.addAccount('B', 'VES', '0'))
    const [a, b] = result.current.state.accounts.map((acc) => acc.id)
    act(() =>
      result.current.addTransfer({
        fromAccountId: a,
        toAccountId: b,
        fromAmount: '40',
        toAmount: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )
    expect(result.current.accountFunds.find((f) => f.accountId === b)?.balance).toBe(40)

    act(() => void result.current.removeAccount(a))

    // Documenta el efecto que el diálogo de borrado avisa: B pierde lo que recibió.
    expect(result.current.state.transfers).toHaveLength(0)
    expect(result.current.accountFunds.find((f) => f.accountId === b)?.balance).toBe(0)
  })

  it('siembra categorías por defecto y arranca sin cuentas', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(result.current.state.accounts).toHaveLength(0)
    expect(result.current.state.categories.length).toBeGreaterThan(0)
    expect(result.current.hasData).toBe(false)
  })

  it('calcula el balance de una cuenta: saldo inicial + ingresos - gastos', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id

    act(() =>
      result.current.addTransaction({
        type: 'income',
        accountId: accId,
        categoryId: 'cat_salary',
        amount: '50',
        date: today,
      })
    )
    act(() =>
      result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '30',
        date: today,
      })
    )

    const balance = result.current.accountFunds.find((b) => b.accountId === accId)
    expect(balance?.balance).toBe(120) // 100 + 50 - 30
  })

  it('el traspaso afecta ambas cuentas y se excluye de las estadísticas', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('A', 'VES', '100'))
    act(() => result.current.addAccount('B', 'VES', '0'))
    const [a, b] = result.current.state.accounts.map((acc) => acc.id)

    act(() =>
      result.current.addTransfer({
        fromAccountId: a,
        toAccountId: b,
        fromAmount: '40',
        toAmount: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const balA = result.current.accountFunds.find((x) => x.accountId === a)?.balance
    const balB = result.current.accountFunds.find((x) => x.accountId === b)?.balance
    expect(balA).toBe(60)
    expect(balB).toBe(40)

    // Los traspasos no cuentan como ingreso ni gasto
    const stats = result.current.computeStats(RATES)
    expect(stats.incomeVsExpense.income).toBe(0)
    expect(stats.incomeVsExpense.expense).toBe(0)
  })

  it('convierte el monto en traspasos entre monedas distintas', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Bs', 'VES', '1000'))
    act(() => result.current.addAccount('USD', 'USD', '0'))
    const [ves, usd] = result.current.state.accounts.map((acc) => acc.id)

    // 40 Bs a USD con tasa 40 Bs/USD → 1 USD
    act(() =>
      result.current.addTransfer({
        fromAccountId: ves,
        toAccountId: usd,
        fromAmount: '40',
        toAmount: '1',
        rateSource: 'bcvUsd',
        rateValue: 40,
        date: today,
      })
    )

    const transfer = result.current.state.transfers[0]
    expect(parseFloat(transfer.toAmount)).toBe(1)
    expect(transfer.rate?.value).toBe('40')
  })

  it('detecta cuando el gasto supera el presupuesto del mes', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id

    act(() => result.current.setBudget('cat_food', new Date().toISOString().slice(0, 7), '100', 'VES'))
    act(() =>
      result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '150',
        date: today,
      })
    )

    const stats = result.current.computeStats(RATES)
    const row = stats.budgetStatus.find((r) => r.budget.categoryId === 'cat_food')
    expect(row?.actual).toBe(150)
    expect(row?.isOver).toBe(true)
  })

  it('concluir mes: arrastra el sobrante (con signo) y marca el mes como concluido', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id

    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)

    // Presupuesto del mes anterior: estimado 100, gastado 10 → sobrante +90
    act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() =>
      result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '10',
        date: `${prevMonth}-15`,
      })
    )

    // El sobrante se calcula como en la UI y se concluye
    const rows = result.current.budgetStatusForMonth(RATES, prevMonth)
    const carryovers: Record<string, number> = {}
    rows.forEach((r) => (carryovers[r.budget.categoryId] = r.effectiveLimit - r.actual))
    expect(carryovers['cat_food']).toBe(90)

    act(() => void result.current.concludeBudgetMonth(prevMonth, curMonth, carryTo(carryovers)))

    expect(result.current.state.concludedMonths).toContain(`${DEFAULT_BUDGET_TEMPLATE_ID}:${prevMonth}`)
    const newBudget = result.current.state.budgets.find(
      (b) => b.categoryId === 'cat_food' && b.month === curMonth
    )
    expect(newBudget?.limit).toBe('100') // estimado se mantiene
    expect(parseFloat(newBudget?.carryover ?? '0')).toBe(90) // extra arrastrado

    // Disponible efectivo del mes nuevo = 100 + 90 = 190
    const curRows = result.current.budgetStatusForMonth(RATES, curMonth)
    const curRow = curRows.find((r) => r.budget.categoryId === 'cat_food')
    expect(curRow?.effectiveLimit).toBe(190)
  })

  describe('reparto del cierre', () => {
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)
    const budgetOf = (r: { current: ReturnType<typeof useWallet> }, categoryId: string, month: string) =>
      r.current.state.budgets.find((b) => b.categoryId === categoryId && b.month === month)

    it('reparte un sobrante entre su categoría, otra categoría, un plan y descartar', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
      act(() => result.current.setBudget('cat_transport', prevMonth, '50', 'VES'))
      act(() => result.current.addGoal('Viaje', 'VES'))
      act(() => result.current.addAccount('Banco', 'VES', '500'))
      const goalId = result.current.state.goals[0].id
      const accountId = result.current.state.accounts[0].id

      act(() =>
        void result.current.concludeBudgetMonth(prevMonth, curMonth, [
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_food' }, amount: 20 },
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: 30 },
          { fromCategoryId: 'cat_food', destination: { kind: 'goal', goalId, accountId }, amount: 40 },
          { fromCategoryId: 'cat_food', destination: { kind: 'discard' }, amount: 10 },
        ])
      )

      expect(result.current.state.concludedMonths).toContain(`${DEFAULT_BUDGET_TEMPLATE_ID}:${prevMonth}`)
      expect(budgetOf(result, 'cat_food', curMonth)?.carryover).toBe('20')
      expect(budgetOf(result, 'cat_transport', curMonth)?.carryover).toBe('30')
      expect(budgetOf(result, 'cat_transport', curMonth)?.limit).toBe('50')
      expect(result.current.goalBalances.find((g) => g.goalId === goalId)?.balance).toBe(40)
      expect(result.current.accountFunds[0]).toMatchObject({ balance: 500, inGoals: 40, available: 460 })

      const history = result.current.state.budgetTransfers
      expect(history).toHaveLength(1)
      expect(history[0]).toMatchObject({
        month: curMonth,
        fromCategoryId: 'cat_food',
        toCategoryId: 'cat_transport',
        extra: '30',
        spent: '0',
        currency: 'VES',
      })
    })

    it('un déficit hacia otra categoría le baja el arrastre', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
      act(() => result.current.setBudget('cat_transport', prevMonth, '50', 'VES'))

      act(() =>
        void result.current.concludeBudgetMonth(prevMonth, curMonth, [
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: -25 },
        ])
      )

      expect(budgetOf(result, 'cat_transport', curMonth)).toMatchObject({ carryover: '0', carriedDeficit: '25' })
      expect(budgetOf(result, 'cat_food', curMonth)?.carryover).toBe('0')
    })

    it('el neto negativo arranca como déficit arrastrado, sin tope, y cuenta como utilizado', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '200', 'VES'))
      act(() => result.current.setBudget('cat_transport', prevMonth, '100', 'VES'))

      act(() =>
        void result.current.concludeBudgetMonth(prevMonth, curMonth, [
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_food' }, amount: 50 },
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: 30 },
          { fromCategoryId: 'cat_transport', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: -150 },
        ])
      )

      expect(budgetOf(result, 'cat_food', curMonth)).toMatchObject({ limit: '200', carryover: '50' })
      expect(budgetOf(result, 'cat_food', curMonth)?.carriedDeficit).toBeUndefined()
      expect(budgetOf(result, 'cat_transport', curMonth)).toMatchObject({
        limit: '100',
        carryover: '0',
        carriedDeficit: '120',
      })

      const rows = result.current.budgetStatusForMonth(RATES, curMonth)
      const transport = rows.find((r) => r.budget.categoryId === 'cat_transport')!
      expect(transport).toMatchObject({ actual: 120, carriedDeficit: 120, effectiveLimit: 100 })
      expect(transport.effectiveLimit - transport.actual).toBe(-20)
      expect(rows.find((r) => r.budget.categoryId === 'cat_food')?.effectiveLimit).toBe(250)
    })

    it('el déficit se netea primero con el extra que ya tenía el mes nuevo', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_transport', prevMonth, '100', 'VES'))
      act(() => result.current.setBudget('cat_transport', curMonth, '100', 'VES', '20'))

      act(() => void result.current.concludeBudgetMonth(prevMonth, curMonth, carryTo({ cat_transport: -50 })))

      expect(budgetOf(result, 'cat_transport', curMonth)).toMatchObject({ carryover: '0', carriedDeficit: '30' })
    })

    it('una categoría destino sin presupuesto se crea con límite 0 y el arrastre recibido', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '100', 'USD'))

      act(() =>
        void result.current.concludeBudgetMonth(prevMonth, curMonth, [
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_health' }, amount: 15 },
        ])
      )

      const created = budgetOf(result, 'cat_health', curMonth)
      expect(created).toMatchObject({ limit: '0', carryover: '15', currency: 'USD' })
    })

    it('rechaza el cierre si una cuenta no alcanza o no es de la moneda del plan', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
      act(() => result.current.setBudget('cat_transport', prevMonth, '100', 'VES'))
      act(() => result.current.addGoal('Viaje', 'VES'))
      act(() => result.current.addAccount('Banco', 'VES', '50'))
      act(() => result.current.addAccount('Zelle', 'USD', '500'))
      const goalId = result.current.state.goals[0].id
      const [bank, zelle] = result.current.state.accounts.map((a) => a.id)
      const close = (accountId: string, amounts: number[]) => {
        let ok = true
        act(() => {
          ok = result.current.concludeBudgetMonth(
            prevMonth,
            curMonth,
            amounts.map((amount, i) => ({
              fromCategoryId: ['cat_food', 'cat_transport'][i],
              destination: { kind: 'goal', goalId, accountId },
              amount,
            }))
          )
        })
        return ok
      }

      // 30 + 30 superan los 50 disponibles, aunque cada uno quepa por separado.
      expect(close(bank, [30, 30])).toBe(false)
      expect(close(zelle, [30])).toBe(false)
      expect(close('', [30])).toBe(false)
      expect(result.current.state.concludedMonths).toEqual([])
      expect(result.current.state.goalContributions).toHaveLength(0)

      expect(close(bank, [30, 20])).toBe(true)
      expect(result.current.goalBalances[0].balance).toBe(50)
    })

    it('ignora un déficit hacia un plan', async () => {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
      act(() => result.current.addGoal('En bolívares', 'VES'))
      const goalId = result.current.state.goals[0].id

      act(() => {
        result.current.concludeBudgetMonth(prevMonth, curMonth, [
          { fromCategoryId: 'cat_food', destination: { kind: 'goal', goalId, accountId: '' }, amount: -10 },
        ])
      })

      expect(result.current.state.goalContributions).toHaveLength(0)
      expect(result.current.state.concludedMonths).toContain(`${DEFAULT_BUDGET_TEMPLATE_ID}:${prevMonth}`)
    })
  })

  it('editar el estimado preserva el extra arrastrado', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const month = new Date().toISOString().slice(0, 7)

    // Inyectar un carryover en el mes actual concluyendo un mes previo
    act(() => result.current.setBudget('cat_food', '2026-04', '50', 'VES'))
    act(() => void result.current.concludeBudgetMonth('2026-04', month, carryTo({ cat_food: 30 })))

    const before = result.current.state.budgets.find((b) => b.categoryId === 'cat_food' && b.month === month)
    expect(parseFloat(before?.carryover ?? '0')).toBe(30)

    // Editar el estimado a 200 no debe borrar el extra
    act(() => result.current.setBudget('cat_food', month, '200', 'VES'))
    const after = result.current.state.budgets.find((b) => b.categoryId === 'cat_food' && b.month === month)
    expect(after?.limit).toBe('200')
    expect(parseFloat(after?.carryover ?? '0')).toBe(30)
  })

  describe('movimientos y completado de planes de ahorro', () => {
    const today = '2026-10-15'

    async function setup() {
      const { result } = renderHook(() => useWallet())
      await waitFor(() => expect(result.current.isMounted).toBe(true))
      act(() => result.current.addAccount('Efectivo', 'USD', '500'))
      act(() => result.current.addAccount('Zelle', 'USD', '300'))
      act(() => result.current.addGoal('Moto', 'USD'))
      const [cash, zelle] = result.current.state.accounts.map((a) => a.id)
      const goalId = result.current.state.goals[0].id
      const funds = (id: string) => result.current.accountFunds.find((f) => f.accountId === id)!
      return { result, cash, zelle, goalId, funds }
    }

    it('eliminar un aporte lo deshace y el dinero vuelve a Disponible', async () => {
      const { result, cash, goalId, funds } = await setup()
      act(() => {
        result.current.moveToGoal({ goalId, accountId: cash, amount: '100', direction: 'in', date: today })
      })
      expect(funds(cash).available).toBe(400)

      const movementId = result.current.state.goalContributions[0].movementId!
      let res: ReturnType<typeof result.current.removeGoalMovement> | undefined
      act(() => {
        res = result.current.removeGoalMovement(movementId)
      })

      expect(res).toEqual({ ok: true })
      expect(result.current.state.goalContributions).toHaveLength(0)
      expect(funds(cash).available).toBe(500)
    })

    it('editar un aporte cambia monto y cuenta conservando el movimiento', async () => {
      const { result, cash, zelle, goalId, funds } = await setup()
      act(() => {
        result.current.moveToGoal({ goalId, accountId: cash, amount: '100', direction: 'in', date: today })
      })
      const movementId = result.current.state.goalContributions[0].movementId!

      act(() => {
        result.current.updateGoalMovement(movementId, {
          goalId,
          accountId: zelle,
          amount: '80',
          direction: 'in',
          date: today,
        })
      })

      expect(result.current.state.goalContributions).toHaveLength(1)
      expect(result.current.state.goalContributions[0]).toMatchObject({
        accountId: zelle,
        amount: '80',
        movementId,
      })
      expect(funds(cash).available).toBe(500)
      expect(funds(zelle).available).toBe(220)
    })

    it('completar gasta lo ahorrado (un gasto por cuenta) y eliminar ese gasto lo devuelve', async () => {
      const { result, cash, zelle, goalId, funds } = await setup()
      act(() => {
        result.current.moveToGoal({ goalId, accountId: cash, amount: '100', direction: 'in', date: today })
      })
      act(() => {
        result.current.moveToGoal({ goalId, accountId: zelle, amount: '50', direction: 'in', date: today })
      })

      act(() => {
        result.current.completeGoal(goalId, today)
      })

      const expenses = result.current.state.transactions.filter((t) => t.completedGoalId === goalId)
      expect(expenses.map((t) => [t.accountId, t.amount, t.categoryId])).toEqual([
        [cash, '100', 'cat_goals'],
        [zelle, '50', 'cat_goals'],
      ])
      expect(result.current.state.goals[0].completedAt).toBeDefined()
      expect(funds(cash)).toMatchObject({ balance: 400, inGoals: 0, available: 400 })

      act(() => {
        result.current.removeTransaction(expenses[0].id)
      })

      expect(result.current.state.transactions.some((t) => t.completedGoalId)).toBe(false)
      expect(result.current.state.goals[0].completedAt).toBeUndefined()
      expect(funds(cash)).toMatchObject({ balance: 500, inGoals: 100, available: 400 })
    })

    describe('entre planes', () => {
      async function setupTransfer() {
        const base = await setup()
        const { result, cash, zelle, goalId: from } = base
        act(() => result.current.addGoal('Viaje', 'USD'))
        act(() => result.current.addGoal('Bolívares', 'VES'))
        const goal = (name: string) => result.current.state.goals.find((g) => g.name === name)!.id
        const to = goal('Viaje')
        act(() => {
          result.current.moveToGoal({ goalId: from, accountId: cash, amount: '100', direction: 'in', date: today })
        })
        act(() => {
          result.current.moveToGoal({ goalId: from, accountId: zelle, amount: '50', direction: 'in', date: today })
        })
        const move = (amount: string, goalId = from, toGoalId = to) => {
          let ok = false
          act(() => {
            ok = result.current.moveToGoal({ goalId, toGoalId, amount, direction: 'transfer', date: today })
          })
          return ok
        }
        const saved = (id: string) => result.current.goalBalances.find((g) => g.goalId === id)?.balance
        const transferId = () =>
          result.current.state.goalContributions.find((c) => c.goalId === to)!.movementId!
        return { ...base, from, to, ves: goal('Bolívares'), move, saved, transferId }
      }

      it('pasa el dinero sin cambiar las cuentas ni registrar ingresos, y se puede devolver', async () => {
        const { result, cash, zelle, from, to, move, saved, funds } = await setupTransfer()

        expect(move('120')).toBe(true)

        expect([saved(from), saved(to)]).toEqual([30, 120])
        expect(funds(cash)).toMatchObject({ balance: 500, inGoals: 100, available: 400 })
        expect(funds(zelle)).toMatchObject({ balance: 300, inGoals: 50, available: 250 })
        expect(result.current.state.transactions).toHaveLength(0)

        expect(move('120', to, from)).toBe(true)
        expect([saved(from), saved(to)]).toEqual([150, 0])
      })

      it('rechaza más de lo ahorrado, otra moneda o el mismo plan', async () => {
        const { from, ves, move, saved } = await setupTransfer()

        expect(move('150.01')).toBe(false)
        expect(move('10', from, ves)).toBe(false)
        expect(move('10', from, from)).toBe(false)
        expect(saved(from)).toBe(150)
      })

      it('se edita y se elimina completo', async () => {
        const { result, from, to, move, saved, transferId } = await setupTransfer()
        move('120')
        const id = transferId()

        act(() => {
          result.current.updateGoalMovement(id, {
            goalId: from,
            toGoalId: to,
            amount: '140',
            direction: 'transfer',
            date: today,
          })
        })
        expect([saved(from), saved(to)]).toEqual([10, 140])
        expect(transferId()).toBe(id)

        act(() => {
          result.current.removeGoalMovement(id)
        })
        expect([saved(from), saved(to)]).toEqual([150, 0])
      })

      it('no deja eliminar un aporte que ya se movió a otro plan', async () => {
        const { result, from, move, saved } = await setupTransfer()
        const contributionId = result.current.state.goalContributions[0].movementId!
        move('120')

        let res: ReturnType<typeof result.current.removeGoalMovement> | undefined
        act(() => {
          res = result.current.removeGoalMovement(contributionId)
        })

        expect(res).toEqual({ ok: false, reason: 'planOverdraw' })
        expect(saved(from)).toBe(30)
      })

      it('no se elimina si uno de los planes está completado', async () => {
        const { result, to, move, transferId } = await setupTransfer()
        move('120')
        act(() => {
          result.current.completeGoal(to, today)
        })

        let res: ReturnType<typeof result.current.removeGoalMovement> | undefined
        act(() => {
          res = result.current.removeGoalMovement(transferId())
        })

        expect(res).toEqual({ ok: false, reason: 'completedPlan' })
      })

      it('al eliminar el plan de origen, el destino conserva su parte como aportes sueltos', async () => {
        const { result, cash, zelle, from, to, move, saved, funds } = await setupTransfer()
        move('120')
        act(() => result.current.removeGoal(from))

        expect(saved(to)).toBe(120)
        expect(result.current.state.goalContributions.map((c) => c.movementId)).toEqual([undefined, undefined])
        expect(funds(cash).available).toBe(400)
        expect(funds(zelle).available).toBe(280)
      })
    })

    it('del gasto de un plan completado no se puede cambiar el monto', async () => {
      const { result, cash, goalId } = await setup()
      act(() => {
        result.current.moveToGoal({ goalId, accountId: cash, amount: '100', direction: 'in', date: today })
      })
      act(() => {
        result.current.completeGoal(goalId, today)
      })
      const expense = result.current.state.transactions.find((t) => t.completedGoalId)!

      let res: ReturnType<typeof result.current.updateTransaction> | undefined
      act(() => {
        res = result.current.updateTransaction(expense.id, { amount: '90' })
      })

      expect(res).toEqual({ ok: false, reason: 'locked' })
    })
  })

  it('persiste el estado en la nube y lo rehidrata', async () => {
    const { result, unmount } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    act(() => result.current.addAccount('Banco', 'USD', '500'))

    // Esperar a que la sincronización por diff escriba en la "nube" simulada.
    await waitFor(() => {
      const accounts = (cloud.store.accounts as { name: string }[] | undefined) ?? []
      expect(accounts.some((a) => a.name === 'Banco')).toBe(true)
    })
    unmount()

    const { result: result2 } = renderHook(() => useWallet())
    await waitFor(() => expect(result2.current.isMounted).toBe(true))
    expect(result2.current.state.accounts[0]?.name).toBe('Banco')
  })
})

describe('useWallet — listas de compras', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('CRUD de listas y productos', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addShoppingList('Mercado', 'shopping', 'var(--wallet-green)'))
    expect(result.current.state.shoppingLists).toHaveLength(1)
    const listId = result.current.state.shoppingLists[0].id

    act(() => result.current.updateShoppingList(listId, { name: 'Mercado del mes' }))
    expect(result.current.state.shoppingLists[0].name).toBe('Mercado del mes')

    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Arroz',
        price: '3',
        currency: 'USD',
        priority: 2,
      })
    )
    expect(result.current.state.shoppingItems).toHaveLength(1)
    const item = result.current.state.shoppingItems[0]
    expect(item.currency).toBe('USD')
    expect(item.priority).toBe(2)
    expect(item.purchased).toBe(false)

    act(() => result.current.updateShoppingItem(item.id, { price: '4' }))
    expect(result.current.state.shoppingItems[0].price).toBe('4')

    act(() => result.current.removeShoppingItem(item.id))
    expect(result.current.state.shoppingItems).toHaveLength(0)
  })

  it('confirmar compra (misma moneda) crea un gasto en Compras y debita la cuenta', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Pan', price: '30', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    // Costo editado a 25 (distinto del precio inicial 30)
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '25',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const item = result.current.state.shoppingItems[0]
    expect(item.purchased).toBe(true)
    expect(item.purchase?.accountId).toBe(accId)
    expect(item.purchase?.transactionId).toBeTruthy()

    const tx = result.current.state.transactions.find((t) => t.id === item.purchase?.transactionId)
    expect(tx?.type).toBe('expense')
    expect(tx?.categoryId).toBe('cat_shopping')
    expect(parseFloat(tx?.amount ?? '0')).toBe(25)

    const balance = result.current.accountFunds.find((b) => b.accountId === accId)
    expect(balance?.balance).toBe(75) // 100 - 25
  })

  it('confirmar compra con conversión debita el monto convertido a la moneda de la cuenta', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Bs', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('Compras'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Cable', price: '2', currency: 'USD', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    // Producto en USD, cuenta en VES, tasa personalizada 40 Bs/USD → 80 Bs
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '2',
        rateSource: 'custom',
        rateValue: 40,
        date: today,
      })
    )

    const item = result.current.state.shoppingItems[0]
    const tx = result.current.state.transactions.find((t) => t.id === item.purchase?.transactionId)
    expect(parseFloat(tx?.amount ?? '0')).toBe(80)
    expect(item.purchase?.rate?.value).toBe('40')

    const balance = result.current.accountFunds.find((b) => b.accountId === accId)
    expect(balance?.balance).toBe(920) // 1000 - 80
  })

  it('deshacer compra elimina la transacción y desmarca el producto', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('L'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'X', price: '30', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '30',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )
    expect(result.current.state.transactions).toHaveLength(1)

    act(() => void result.current.undoPurchase(itemId, RATES))
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.state.shoppingItems[0].purchased).toBe(false)
    expect(result.current.state.shoppingItems[0].purchase).toBeUndefined()
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(100)
  })

  it('eliminar una lista borra sus productos y las transacciones de sus compras', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('L'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'X', price: '20', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '20',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )
    expect(result.current.state.transactions).toHaveLength(1)

    act(() => result.current.removeShoppingList(listId))
    expect(result.current.state.shoppingLists).toHaveLength(0)
    expect(result.current.state.shoppingItems).toHaveLength(0)
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(100)
  })

  it('confirmar compra con categoría explícita registra el gasto en esa categoría', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Pan', price: '30', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        categoryId: 'cat_food',
        cost: '30',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const item = result.current.state.shoppingItems[0]
    const tx = result.current.state.transactions.find((t) => t.id === item.purchase?.transactionId)
    expect(tx?.categoryId).toBe('cat_food')
    // Un producto comprado siempre lleva la categoría de su gasto.
    expect(item.categoryId).toBe('cat_food')
  })

  it('sin categoría explícita usa la del producto, y si no la hay cae en Compras', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '500'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Harina',
        price: '10',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Taladro', price: '20', currency: 'VES', priority: 4 })
    )
    const [conCat, sinCat] = result.current.state.shoppingItems

    act(() =>
      result.current.confirmPurchase({
        itemId: conCat.id,
        accountId: accId,
        cost: '10',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )
    act(() =>
      result.current.confirmPurchase({
        itemId: sinCat.id,
        accountId: accId,
        cost: '20',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const txOf = (title: string) => {
      const it = result.current.state.shoppingItems.find((x) => x.title === title)!
      return result.current.state.transactions.find((t) => t.id === it.purchase?.transactionId)
    }
    expect(txOf('Harina')?.categoryId).toBe('cat_food')
    expect(txOf('Taladro')?.categoryId).toBe('cat_shopping')
  })

  it('una categoría de ingreso o inexistente no ensucia el gasto: cae en Compras', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('L'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'X', price: '10', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        categoryId: 'cat_salary', // de ingreso
        cost: '10',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const item = result.current.state.shoppingItems[0]
    const tx = result.current.state.transactions.find((t) => t.id === item.purchase?.transactionId)
    expect(tx?.categoryId).toBe('cat_shopping')
    expect(tx?.type).toBe('expense')
  })

  it('cambiar la categoría de una compra mueve el presupuesto sin tocar el saldo', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const curMonth = new Date().toISOString().slice(0, 7)
    act(() => result.current.setBudget('cat_shopping', curMonth, '500', 'VES'))
    act(() => result.current.setBudget('cat_food', curMonth, '500', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Pan', price: '40', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    const actualOf = (categoryId: string) =>
      result.current.budgetStatusForMonth(RATES, curMonth).find((r) => r.budget.categoryId === categoryId)
        ?.actual
    expect(actualOf('cat_shopping')).toBe(40)
    expect(actualOf('cat_food')).toBe(0)
    const balanceBefore = result.current.accountFunds.find((b) => b.accountId === accId)?.balance

    act(() => result.current.updateShoppingItem(itemId, { categoryId: 'cat_food' }))

    expect(actualOf('cat_shopping')).toBe(0)
    expect(actualOf('cat_food')).toBe(40)
    // Lo que no debe moverse: el dinero.
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(balanceBefore)
    expect(result.current.state.transactions).toHaveLength(1)
  })

  it('cambiar la categoría de una compra vieja no toca el presupuesto del mes actual', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)
    act(() => result.current.setBudget('cat_food', prevMonth, '500', 'VES'))
    act(() => result.current.setBudget('cat_food', curMonth, '500', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({ listId, title: 'Pan', price: '40', currency: 'VES', priority: 4 })
    )
    const itemId = result.current.state.shoppingItems[0].id

    // Compra fechada en el mes pasado
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: `${prevMonth}-15`,
      })
    )

    const actualOf = (month: string, categoryId: string) =>
      result.current.budgetStatusForMonth(RATES, month).find((r) => r.budget.categoryId === categoryId)
        ?.actual

    act(() => result.current.updateShoppingItem(itemId, { categoryId: 'cat_food' }))

    expect(actualOf(prevMonth, 'cat_food')).toBe(40)
    expect(actualOf(curMonth, 'cat_food')).toBe(0)
  })

  it('borrar la categoría de un producto comprado lo devuelve a pendiente', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    )

    act(() => result.current.removeCategory('cat_food'))

    const item = result.current.state.shoppingItems[0]
    expect(item.purchased).toBe(false)
    expect(item.purchase).toBeUndefined()
    expect(item.categoryId).toBeUndefined()
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(1000)
  })

  it('reasignar una categoría remapea la de los productos', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )

    act(() => result.current.reassignCategory('cat_food', 'cat_other_exp', 'merge'))

    expect(result.current.state.shoppingItems[0].categoryId).toBe('cat_other_exp')
  })

  it('deshacer una compra de un mes concluido devuelve el gasto como extra', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)

    act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: `${prevMonth}-15`,
      })
    )

    // Se concluye el mes como lo hace la UI: sobrante = 100 - 40 = 60
    const rows = result.current.budgetStatusForMonth(RATES, prevMonth)
    const carryovers: Record<string, number> = {}
    rows.forEach((r) => (carryovers[r.budget.categoryId] = r.effectiveLimit - r.actual))
    expect(carryovers['cat_food']).toBe(60)
    act(() => void result.current.concludeBudgetMonth(prevMonth, curMonth, carryTo(carryovers)))

    const curRow = () =>
      result.current.budgetStatusForMonth(RATES, curMonth).find((r) => r.budget.categoryId === 'cat_food')
    expect(curRow()?.effectiveLimit).toBe(160) // 100 estimado + 60 arrastrado

    let res: ReturnType<typeof result.current.undoPurchase> | undefined
    act(() => {
      res = result.current.undoPurchase(itemId, RATES)
    })

    // El gasto de 40 se libera y vuelve como extra: el arrastre pasa a ser 100.
    expect(res).toEqual({ kind: 'carryover', amount: 40, currency: 'VES' })
    expect(curRow()?.effectiveLimit).toBe(200)
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.state.shoppingItems[0].purchased).toBe(false)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(1000)
  })

  it('deshacer una compra de un mes concluido y descartar no toca el presupuesto', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)
    act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: `${prevMonth}-15`,
      })
    )
    const rows = result.current.budgetStatusForMonth(RATES, prevMonth)
    const carryovers: Record<string, number> = {}
    rows.forEach((r) => (carryovers[r.budget.categoryId] = r.effectiveLimit - r.actual))
    act(() => void result.current.concludeBudgetMonth(prevMonth, curMonth, carryTo(carryovers)))
    const curLimit = () =>
      result.current
        .budgetStatusForMonth(RATES, curMonth)
        .find((r) => r.budget.categoryId === 'cat_food')?.effectiveLimit

    // La vista previa no toca nada y dice qué se ofrecería.
    const plan = result.current.previewUndoPurchase(itemId, RATES)
    expect(plan).toMatchObject({ kind: 'carryover', amount: 40, currency: 'VES', categoryName: 'Comida' })
    expect(curLimit()).toBe(160)
    expect(result.current.state.shoppingItems[0].purchased).toBe(true)

    let res: ReturnType<typeof result.current.undoPurchase> | undefined
    act(() => {
      res = result.current.undoPurchase(itemId, RATES, false)
    })

    expect(res).toEqual({ kind: 'discarded', amount: 40, currency: 'VES' })
    expect(curLimit()).toBe(160) // el presupuesto de este mes no cambió
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.state.shoppingItems[0].purchased).toBe(false)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(1000)
  })

  it('deshacer una compra de un mes sin concluir no añade extra', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)
    act(() => result.current.setBudget('cat_food', curMonth, '100', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: `${prevMonth}-15`,
      })
    )

    let res: ReturnType<typeof result.current.undoPurchase> | undefined
    act(() => {
      res = result.current.undoPurchase(itemId, RATES)
    })

    // El mes no se concluyó: su presupuesto se recalcula solo, nada que corregir.
    expect(res).toEqual({ kind: 'plain' })
    const row = result.current
      .budgetStatusForMonth(RATES, curMonth)
      .find((r) => r.budget.categoryId === 'cat_food')
    expect(row?.effectiveLimit).toBe(100)
  })

  it('sin presupuesto este mes, deshacer una compra concluida solo deshace', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = result.current.state.accounts[0].id
    const prevMonth = '2026-05'
    const curMonth = new Date().toISOString().slice(0, 7)
    act(() => result.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => result.current.addShoppingList('Bodega'))
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: '40',
        currency: 'VES',
        priority: 4,
        categoryId: 'cat_food',
      })
    )
    const itemId = result.current.state.shoppingItems[0].id
    act(() =>
      result.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: `${prevMonth}-15`,
      })
    )
    // Se marca el mes como concluido sin arrastrar a ninguna categoría.
    act(() => void result.current.concludeBudgetMonth(prevMonth, curMonth, []))
    // Y se quita el presupuesto que la conclusión creó en el mes actual.
    const created = result.current.state.budgets.find(
      (b) => b.categoryId === 'cat_food' && b.month === curMonth
    )
    act(() => result.current.removeBudget(created!.id))

    let res: ReturnType<typeof result.current.undoPurchase> | undefined
    act(() => {
      res = result.current.undoPurchase(itemId, RATES)
    })

    expect(res).toEqual({ kind: 'plain' })
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.state.shoppingItems[0].purchased).toBe(false)
  })

  it('persiste listas y productos en la nube y los rehidrata', async () => {
    const { result, unmount } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addShoppingList('Ferretería', 'home'))
    await waitFor(() => {
      const lists = (cloud.store.shoppingLists as { name: string }[] | undefined) ?? []
      expect(lists.some((l) => l.name === 'Ferretería')).toBe(true)
    })
    const listId = result.current.state.shoppingLists[0].id
    act(() =>
      result.current.addShoppingItem({
        listId,
        title: 'Tornillos',
        price: '5',
        currency: 'USD',
        priority: 4,
        categoryId: 'cat_other_exp',
      })
    )
    await waitFor(() => {
      const items = (cloud.store.shoppingItems as { title: string }[] | undefined) ?? []
      expect(items.some((it) => it.title === 'Tornillos')).toBe(true)
    })
    unmount()

    const { result: result2 } = renderHook(() => useWallet())
    await waitFor(() => expect(result2.current.isMounted).toBe(true))
    expect(result2.current.state.shoppingLists[0]?.name).toBe('Ferretería')
    expect(result2.current.state.shoppingItems[0]?.title).toBe('Tornillos')
    expect(result2.current.state.shoppingItems[0]?.categoryId).toBe('cat_other_exp')
  })
})

describe('useWallet — saldo nunca negativo', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('rechaza un gasto que supera el saldo de la cuenta', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id

    let ok = true
    act(() => {
      ok = result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '150',
        date: today,
      })
    })
    expect(ok).toBe(false)
    expect(result.current.state.transactions).toHaveLength(0)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(100)
  })

  it('permite el gasto exacto y bloquea el que deja saldo negativo por comisión', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Efectivo', 'VES', '100'))
    const accId = result.current.state.accounts[0].id

    let ok = false
    act(() => {
      ok = result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '100',
        date: today,
      })
    })
    expect(ok).toBe(true)
    expect(result.current.accountFunds.find((b) => b.accountId === accId)?.balance).toBe(0)

    // Con saldo 0, cualquier gasto adicional se rechaza.
    let ok2 = true
    act(() => {
      ok2 = result.current.addTransaction({
        type: 'expense',
        accountId: accId,
        categoryId: 'cat_food',
        amount: '1',
        date: today,
      })
    })
    expect(ok2).toBe(false)
  })

  it('rechaza un traspaso que deja la cuenta origen en negativo', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('A', 'VES', '50'))
    act(() => result.current.addAccount('B', 'VES', '0'))
    const [a, b] = result.current.state.accounts.map((acc) => acc.id)

    let ok = true
    act(() => {
      ok = result.current.addTransfer({
        fromAccountId: a,
        toAccountId: b,
        fromAmount: '80',
        toAmount: '80',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    })
    expect(ok).toBe(false)
    expect(result.current.state.transfers).toHaveLength(0)
    expect(result.current.accountFunds.find((x) => x.accountId === a)?.balance).toBe(50)
  })
})

describe('useWallet — plantillas de presupuesto', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('siembra la plantilla por defecto y la deja activa', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(result.current.state.activeBudgetTemplateId).toBe(DEFAULT_BUDGET_TEMPLATE_ID)
    expect(
      result.current.state.budgetTemplates.some((t) => t.id === DEFAULT_BUDGET_TEMPLATE_ID)
    ).toBe(true)
  })

  it('la misma categoría puede tener presupuesto en varias plantillas (uno por plantilla)', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const month = new Date().toISOString().slice(0, 7)

    let tplId = ''
    act(() => {
      tplId = result.current.addBudgetTemplate({ name: 'Viaje' })
    })
    act(() => result.current.setBudget('cat_food', month, '100', 'VES'))
    act(() => result.current.setBudget('cat_food', month, '250', 'VES', '0', tplId))

    const foodBudgets = result.current.state.budgets.filter(
      (b) => b.categoryId === 'cat_food' && b.month === month
    )
    expect(foodBudgets).toHaveLength(2)

    act(() => result.current.setBudget('cat_food', month, '120', 'VES'))
    const again = result.current.state.budgets.filter(
      (b) => b.categoryId === 'cat_food' && b.month === month
    )
    expect(again).toHaveLength(2)
    expect(again.find((b) => b.templateId === DEFAULT_BUDGET_TEMPLATE_ID)?.limit).toBe('120')
    expect(again.find((b) => b.templateId === tplId)?.limit).toBe('250')
  })

  it('applyBudgetTemplate cambia la activa, suma el extra migrado y registra el traspaso', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const month = new Date().toISOString().slice(0, 7)

    let tplId = ''
    act(() => {
      tplId = result.current.addBudgetTemplate({ name: 'Plan B' })
    })
    act(() => result.current.setBudget('cat_food', month, '100', 'VES', '0', tplId))

    act(() =>
      result.current.applyBudgetTemplate(tplId, month, [
        {
          fromCategoryId: 'cat_transport',
          toCategoryId: 'cat_food',
          extra: 30,
          spent: 10,
          currency: 'VES',
        },
      ])
    )
    expect(result.current.state.activeBudgetTemplateId).toBe(tplId)
    const b = result.current.state.budgets.find(
      (x) => x.templateId === tplId && x.categoryId === 'cat_food' && x.month === month
    )
    expect(parseFloat(b?.carryover ?? '0')).toBe(30)

    const bt = result.current.state.budgetTransfers.find(
      (t) => t.toTemplateId === tplId && t.toCategoryId === 'cat_food'
    )
    expect(bt).toBeDefined()
    expect(bt?.fromTemplateId).toBe(DEFAULT_BUDGET_TEMPLATE_ID)
    expect(bt?.fromCategoryId).toBe('cat_transport')
    expect(bt?.extra).toBe('30')
    expect(bt?.spent).toBe('10')
    expect(bt?.month).toBe(month)

    const rows = result.current.budgetStatusForMonth(RATES, month)
    const food = rows.find((r) => r.budget.categoryId === 'cat_food')
    expect(food?.actual).toBe(10)
    expect(food?.effectiveLimit).toBe(130)
  })

  it('eliminar una plantilla borra sus presupuestos y vuelve a la predeterminada', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const month = new Date().toISOString().slice(0, 7)

    let tplId = ''
    act(() => {
      tplId = result.current.addBudgetTemplate({ name: 'Temporal' })
    })
    act(() => result.current.setBudget('cat_food', month, '80', 'VES', '0', tplId))
    act(() => result.current.applyBudgetTemplate(tplId, month, []))
    expect(result.current.state.activeBudgetTemplateId).toBe(tplId)

    act(() => result.current.removeBudgetTemplate(tplId))
    expect(result.current.state.budgetTemplates.some((t) => t.id === tplId)).toBe(false)
    expect(result.current.state.budgets.some((b) => b.templateId === tplId)).toBe(false)
    expect(result.current.state.activeBudgetTemplateId).toBe(DEFAULT_BUDGET_TEMPLATE_ID)
  })

  it('persiste plantillas en la nube y las rehidrata', async () => {
    const { result, unmount } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    let tplId = ''
    act(() => {
      tplId = result.current.addBudgetTemplate({
        name: 'Ahorro',
        description: 'sobrio',
        icon: 'savings',
      })
    })
    await waitFor(() => {
      const tpls = (cloud.store.budgetTemplates as { name: string }[] | undefined) ?? []
      expect(tpls.some((t) => t.name === 'Ahorro')).toBe(true)
    })
    unmount()

    const { result: result2 } = renderHook(() => useWallet())
    await waitFor(() => expect(result2.current.isMounted).toBe(true))
    expect(result2.current.state.budgetTemplates.some((t) => t.id === tplId)).toBe(true)
  })
})

describe('convertTransferAmount', () => {
  it('misma moneda: idéntico', () => {
    expect(convertTransferAmount(100, 'VES', 'VES', 0)).toBe(100)
  })
  it('VES → divisa: divide por la tasa', () => {
    expect(convertTransferAmount(40, 'VES', 'USD', 40)).toBe(1)
  })
  it('divisa → VES: multiplica por la tasa', () => {
    expect(convertTransferAmount(1, 'USD', 'VES', 40)).toBe(40)
  })
  it('divisa → divisa: multiplica (destino por unidad origen)', () => {
    expect(convertTransferAmount(10, 'USD', 'EUR', 0.9)).toBe(9)
  })
})

describe('useWallet — Saldo de la cuenta, En planes y Disponible', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('aportar a un plan baja el Disponible y deja el Saldo de la cuenta intacto', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD', '1000'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id

    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '200', direction: 'in', date: today })
    })

    const funds = result.current.accountFunds.find((f) => f.accountId === accountId)
    expect(funds?.balance).toBe(500)
    expect(funds?.inGoals).toBe(200)
    expect(funds?.available).toBe(300)
  })

  it('guardar el diálogo de editar cuenta sin cambios no mueve el saldo', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD', '1000'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '50',
        date: today,
      })
    })
    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '200', direction: 'in', date: today })
    })

    // El diálogo prellena con el Saldo de la cuenta y se guarda sin tocarlo.
    const prefilled = result.current.accountFunds.find((f) => f.accountId === accountId)!.balance
    act(() => void result.current.setAccountBalance(accountId, prefilled))

    const after = result.current.accountFunds.find((f) => f.accountId === accountId)
    expect(after?.balance).toBe(prefilled)
    expect(after?.inGoals).toBe(200)
    expect(after?.available).toBe(250)
  })

  it('el Patrimonio neto incluye el dinero apartado en planes', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD', '1000'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '200', direction: 'in', date: today })
    })

    expect(result.current.netWorthIn('USD', RATES).value).toBe(500)
    expect(result.current.computeStats(RATES).netWorth).toBe(500)
  })

  it('retirar de un plan hacia la cuenta sube el Disponible, baja En planes y no toca el Saldo', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD', '1000'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '200', direction: 'in', date: today })
    })

    let ok = false
    act(() => {
      ok = result.current.moveToGoal({ goalId, accountId, amount: '80', direction: 'out', date: today })
    })

    expect(ok).toBe(true)
    const funds = result.current.accountFunds.find((f) => f.accountId === accountId)
    expect(funds?.balance).toBe(500)
    expect(funds?.inGoals).toBe(120)
    expect(funds?.available).toBe(380)
  })

  it('rechaza retirar de un plan más de lo ahorrado', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '100', direction: 'in', date: today })
    })

    let ok = true
    act(() => {
      ok = result.current.moveToGoal({ goalId, accountId, amount: '100.01', direction: 'out', date: today })
    })

    expect(ok).toBe(false)
    expect(result.current.state.goalContributions).toHaveLength(1)
    expect(result.current.goalBalances.find((g) => g.goalId === goalId)?.balance).toBe(100)
  })

  it('permite retirar exactamente lo ahorrado en un plan', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD'))
    const accountId = result.current.state.accounts[0].id
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.moveToGoal({ goalId, accountId, amount: '100', direction: 'in', date: today })
    })

    let ok = false
    act(() => {
      ok = result.current.moveToGoal({ goalId, accountId, amount: '100', direction: 'out', date: today })
    })

    expect(ok).toBe(true)
    expect(result.current.goalBalances.find((g) => g.goalId === goalId)?.balance).toBe(0)
  })

  it('un plan sin Meta y uno con la Meta alcanzada siguen aceptando aportes', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('Banco', 'USD', '5000'))
    act(() => result.current.addGoal('Colchón', 'USD'))
    act(() => result.current.addGoal('Viaje', 'USD', '100'))
    const accountId = result.current.state.accounts[0].id
    const [sinMeta, conMeta] = result.current.state.goals.map((g) => g.id)

    expect(result.current.state.goals[0].target).toBeUndefined()

    const results: boolean[] = []
    act(() => {
      results.push(
        result.current.moveToGoal({ goalId: sinMeta, accountId, amount: '3000', direction: 'in', date: today })
      )
    })
    act(() => {
      results.push(
        result.current.moveToGoal({ goalId: conMeta, accountId, amount: '100', direction: 'in', date: today })
      )
    })
    act(() => {
      results.push(
        result.current.moveToGoal({ goalId: conMeta, accountId, amount: '50', direction: 'in', date: today })
      )
    })

    expect(results).toEqual([true, true, true])
    expect(result.current.goalBalances.find((g) => g.goalId === sinMeta)?.balance).toBe(3000)
    expect(result.current.goalBalances.find((g) => g.goalId === conMeta)?.balance).toBe(150)
  })

  it('rechaza retirar hacia una cuenta lo que aportó otra', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addAccount('A', 'USD', '500'))
    act(() => result.current.addAccount('B', 'USD', '500'))
    act(() => result.current.addGoal('Viaje', 'USD'))
    const [a, b] = result.current.state.accounts.map((acc) => acc.id)
    const goalId = result.current.state.goals[0].id
    act(() => {
      result.current.moveToGoal({ goalId, accountId: a, amount: '100', direction: 'in', date: today })
    })

    let ok = true
    act(() => {
      ok = result.current.moveToGoal({ goalId, accountId: b, amount: '100', direction: 'out', date: today })
    })

    expect(ok).toBe(false)
    const fundsB = result.current.accountFunds.find((f) => f.accountId === b)
    expect(fundsB?.inGoals).toBe(0)
    expect(fundsB?.available).toBe(500)
    expect(result.current.goalBalances.find((g) => g.goalId === goalId)?.balance).toBe(100)
  })
})

describe('useWallet — el dinero de un plan siempre tiene cuenta', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  const DATE = '2026-10-01'
  const at = '2026-10-01T00:00:00.000Z'
  const account = (id: string, openingBalance: string, currency = 'USD') => ({
    id, name: id, currency, openingBalance, icon: 'wallet', createdAt: at,
  })
  const goal = (id: string, extra = {}) => ({ id, name: id, currency: 'USD', createdAt: at, ...extra })
  const gc = (id: string, goalId: string, amount: string, accountId?: string, extra = {}) => ({
    id, goalId, accountId, amount, date: DATE, createdAt: at, ...extra,
  })

  async function load(store: Record<string, any>) {
    cloud.store = store
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    const funds = (id: string) => result.current.accountFunds.find((f) => f.accountId === id)!
    const saved = (id: string) => result.current.goalBalances.find((g) => g.goalId === id)?.balance
    const run = (fn: () => boolean) => {
      let ok = false
      act(() => {
        ok = fn()
      })
      return ok
    }
    return { result, funds, saved, run }
  }

  describe('eliminar una cuenta', () => {
    const store = () => ({
      accounts: [account('A', '500'), account('B', '150'), account('V', '900', 'VES')],
      goals: [goal('p')],
      goalContributions: [gc('c1', 'p', '100', 'A'), gc('c2', 'p', '50', 'B')],
    })

    it('con dinero en planes exige decir qué hacer con él', async () => {
      const { result, run } = await load(store())
      expect(run(() => result.current.removeAccount('A'))).toBe(false)
      expect(result.current.state.accounts).toHaveLength(3)
    })

    it('pasarlo a otra cuenta conserva el plan y lo sube a la nube', async () => {
      const { result, funds, saved, run } = await load(store())
      expect(run(() => result.current.removeAccount('A', { kind: 'reassign', accountId: 'B' }))).toBe(true)

      expect(saved('p')).toBe(150)
      expect(funds('B')).toMatchObject({ balance: 150, inGoals: 150, available: 0 })
      await waitFor(() => expect(cloud.store.accounts).toHaveLength(2))
      expect(cloud.store.goalContributions.map((c: any) => c.accountId)).toEqual(['B', 'B'])
    })

    it('rechaza pasarlo a una cuenta sin Disponible suficiente o de otra moneda', async () => {
      const data = store()
      data.accounts[1].openingBalance = '149'
      const { result, run } = await load(data)
      expect(run(() => result.current.removeAccount('A', { kind: 'reassign', accountId: 'B' }))).toBe(false)
      expect(run(() => result.current.removeAccount('A', { kind: 'reassign', accountId: 'V' }))).toBe(false)
    })

    it('quitarlo de los planes baja solo lo de esa cuenta', async () => {
      const { result, saved, run } = await load(store())
      expect(run(() => result.current.removeAccount('A', { kind: 'remove' }))).toBe(true)
      expect(saved('p')).toBe(50)
      expect(result.current.state.goalContributions.every((c) => c.accountId)).toBe(true)
    })

    it('rechaza si deshacer sus traspasos deja otra cuenta en negativo', async () => {
      const { result, run } = await load({
        accounts: [account('A', '500'), account('B', '0')],
        goals: [goal('p')],
        goalContributions: [gc('c1', 'p', '80', 'B')],
        transfers: [
          { id: 't', fromAccountId: 'A', toAccountId: 'B', fromAmount: '100', toAmount: '100', date: DATE, createdAt: at },
        ],
      })
      expect(run(() => result.current.removeAccount('A'))).toBe(false)
      expect(result.current.state.accounts).toHaveLength(2)
    })

    it('lo que aportó a un plan completado se va con ella: reabrirlo no trae dinero suelto', async () => {
      const { result, funds, saved, run } = await load({
        accounts: [account('A', '500'), account('B', '500')],
        goals: [goal('p', { target: '150' })],
        goalContributions: [gc('c1', 'p', '100', 'A'), gc('c2', 'p', '50', 'B')],
      })
      expect(run(() => result.current.completeGoal('p', DATE))).toBe(true)
      expect(run(() => result.current.removeAccount('A'))).toBe(true)

      act(() => {
        result.current.removeTransaction(result.current.state.transactions[0].id)
      })
      expect(result.current.state.goals[0].completedAt).toBeUndefined()
      expect(saved('p')).toBe(50)
      expect(funds('B')).toMatchObject({ balance: 500, inGoals: 50 })
    })

    it('con un movimiento entre planes, ambos quedan a nombre de la otra cuenta', async () => {
      const { result, funds, saved, run } = await load({
        accounts: [account('A', '500'), account('B', '500')],
        goals: [goal('p'), goal('q')],
        goalContributions: [gc('c1', 'p', '100', 'A')],
      })
      run(() =>
        result.current.moveToGoal({ goalId: 'p', toGoalId: 'q', amount: '60', direction: 'transfer', date: DATE })
      )
      expect(run(() => result.current.removeAccount('A', { kind: 'reassign', accountId: 'B' }))).toBe(true)
      expect([saved('p'), saved('q')]).toEqual([40, 60])
      expect(funds('B')).toMatchObject({ inGoals: 100, available: 400 })
    })
  })

  describe('dinero sin cuenta de datos viejos', () => {
    const store = () => ({
      accounts: [account('A', '500'), account('B', '30')],
      goals: [goal('p')],
      goalContributions: [gc('c1', 'p', '400', 'A'), gc('c2', 'p', '100')],
    })

    it('no se puede retirar, mover ni completar', async () => {
      const { result, run } = await load({ ...store(), goals: [goal('p'), goal('q')] })
      const out = { goalId: 'p', accountId: 'A', amount: '401', direction: 'out' as const, date: DATE }
      expect(run(() => result.current.moveToGoal(out))).toBe(false)
      expect(
        run(() =>
          result.current.moveToGoal({ goalId: 'p', toGoalId: 'q', amount: '401', direction: 'transfer', date: DATE })
        )
      ).toBe(false)
      expect(run(() => result.current.completeGoal('p', DATE))).toBe(false)
      expect(result.current.state.transactions).toHaveLength(0)
    })

    it('se reparte entre varias cuentas sin cambiar lo ahorrado', async () => {
      const { result, funds, saved, run } = await load(store())
      expect(run(() => result.current.assignLooseMoney('p', 'B', '31'))).toBe(false)
      expect(run(() => result.current.assignLooseMoney('p', 'B', '30'))).toBe(true)
      expect(run(() => result.current.assignLooseMoney('p', 'A', '71'))).toBe(false)
      expect(run(() => result.current.assignLooseMoney('p', 'A', '70'))).toBe(true)

      expect(saved('p')).toBe(500)
      expect(funds('A')).toMatchObject({ balance: 500, inGoals: 470, available: 30 })
      expect(funds('B')).toMatchObject({ balance: 30, inGoals: 30, available: 0 })
      expect(result.current.state.goalContributions.every((c) => c.accountId)).toBe(true)
    })

    it('quitarlo solo baja el plan, y respeta lo que un retiro viejo ya sacó', async () => {
      const data = store()
      data.goalContributions.push(gc('c3', 'p', '-30', undefined, { movementId: 'm' }))
      const { result, funds, saved } = await load(data)
      act(() => result.current.discardLooseMoney('p'))
      expect(saved('p')).toBe(400)
      expect(funds('A').inGoals).toBe(400)
    })
  })

  it('la moneda no cambia si ya hay dinero registrado', async () => {
    const { result } = await load({
      accounts: [account('A', '500'), account('B', '10')],
      goals: [goal('p'), goal('q')],
      goalContributions: [gc('c1', 'p', '100', 'A')],
    })
    act(() => {
      for (const id of ['A', 'B']) result.current.updateAccount(id, { name: `${id}2`, currency: 'VES' })
      for (const id of ['p', 'q']) result.current.updateGoal(id, { currency: 'VES' })
    })
    expect(result.current.state.accounts.map((a) => [a.name, a.currency])).toEqual([['A2', 'USD'], ['B2', 'VES']])
    expect(result.current.state.goals.map((g) => g.currency)).toEqual(['USD', 'VES'])
  })

  it('el saldo no baja de lo que la cuenta tiene en planes', async () => {
    const { result, funds, run } = await load({
      accounts: [account('A', '500')],
      goals: [goal('p')],
      goalContributions: [gc('c1', 'p', '100', 'A')],
    })
    expect(run(() => result.current.setAccountBalance('A', 99))).toBe(false)
    expect(run(() => result.current.setAccountBalance('A', 100))).toBe(true)
    expect(funds('A')).toMatchObject({ balance: 100, available: 0 })
  })
})

describe('useWallet — moneda de visualización', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  it('arranca en USD y sin override de patrimonio', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(result.current.state.displayCurrency).toBe('USD')
    expect(result.current.state.netWorthCurrencyOverride).toBeUndefined()
  })

  it('persiste el override de patrimonio sin tocar la preferencia', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.setNetWorthCurrency('EUR'))

    await waitFor(() => expect(cloud.store.netWorthCurrencyOverride).toBe('EUR'))
    expect(result.current.state.displayCurrency).toBe('USD')
    expect(cloud.store.displayCurrency).toBe('USD')
  })

  it('quitar el override lo devuelve a la preferencia', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.setNetWorthCurrency('EUR'))
    await waitFor(() => expect(cloud.store.netWorthCurrencyOverride).toBe('EUR'))

    act(() => result.current.setNetWorthCurrency(undefined))

    await waitFor(() => expect(cloud.store.netWorthCurrencyOverride).toBeUndefined())
    expect(result.current.state.netWorthCurrencyOverride).toBeUndefined()
  })

  it('cambiar la preferencia no borra el override de patrimonio', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.setNetWorthCurrency('EUR'))
    act(() => result.current.setDisplayCurrency('VES'))

    await waitFor(() => expect(cloud.store.displayCurrency).toBe('VES'))
    expect(result.current.state.netWorthCurrencyOverride).toBe('EUR')
  })

  it('sube la moneda de patrimonio legada de localStorage y borra la clave', async () => {
    localStorage.setItem('bolivar_networth_currency_v1', 'EUR')

    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(result.current.state.netWorthCurrencyOverride).toBe('EUR')
    await waitFor(() => expect(cloud.store.netWorthCurrencyOverride).toBe('EUR'))
    await waitFor(() => expect(localStorage.getItem('bolivar_networth_currency_v1')).toBeNull())
  })

  it('el override de la nube le gana al valor legado', async () => {
    localStorage.setItem('bolivar_networth_currency_v1', 'EUR')
    cloud.store.netWorthCurrencyOverride = 'VES'

    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(result.current.state.netWorthCurrencyOverride).toBe('VES')
  })

  it('ignora un valor legado corrupto', async () => {
    localStorage.setItem('bolivar_networth_currency_v1', 'BTC')

    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(result.current.state.netWorthCurrencyOverride).toBeUndefined()
  })

  it('persiste la moneda del total de una lista de compras', async () => {
    const { result } = renderHook(() => useWallet())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.addShoppingList('Mercado'))
    const listId = result.current.state.shoppingLists[0].id
    expect(result.current.state.shoppingLists[0].totalCurrencyOverride).toBeUndefined()

    act(() => result.current.updateShoppingList(listId, { totalCurrencyOverride: 'VES' }))

    await waitFor(() => {
      const stored = (cloud.store.shoppingLists as any[] | undefined) ?? []
      expect(stored[0]?.totalCurrencyOverride).toBe('VES')
    })
  })
})

describe('useWallet — editar y eliminar movimientos', () => {
  beforeEach(() => {
    localStorage.clear()
    cloud.store = {}
    vi.clearAllMocks()
  })

  const prevMonth = '2026-05'
  const curMonth = new Date().toISOString().slice(0, 7)

  async function setup() {
    const hook = renderHook(() => useWallet())
    await waitFor(() => expect(hook.result.current.isMounted).toBe(true))
    return hook.result
  }
  type W = Awaited<ReturnType<typeof setup>>

  const balanceOf = (w: W, accountId: string) =>
    w.current.accountFunds.find((f) => f.accountId === accountId)?.balance

  /** Una cuenta en VES con 1000 y un producto pagado con ella. */
  function buy(w: W, opts: { categoryId?: string; date?: string; price?: string } = {}) {
    act(() => w.current.addAccount('Efectivo', 'VES', '1000'))
    const accId = w.current.state.accounts[0].id
    act(() => w.current.addShoppingList('Bodega'))
    const listId = w.current.state.shoppingLists[0].id
    act(() =>
      w.current.addShoppingItem({
        listId,
        title: 'Pan',
        price: opts.price ?? '40',
        currency: 'VES',
        priority: 4,
        categoryId: opts.categoryId ?? 'cat_food',
      })
    )
    const itemId = w.current.state.shoppingItems[0].id
    act(() =>
      w.current.confirmPurchase({
        itemId,
        accountId: accId,
        cost: opts.price ?? '40',
        rateSource: 'custom',
        rateValue: 0,
        date: opts.date ?? today,
      })
    )
    return { accId, itemId, txId: w.current.state.transactions[0].id }
  }

  /** Concluye `prevMonth` como lo hace la UI: sobrante = efectivo − gastado. */
  function concludePrev(w: W) {
    const carryovers: Record<string, number> = {}
    w.current
      .budgetStatusForMonth(RATES, prevMonth)
      .forEach((r) => (carryovers[r.budget.categoryId] = r.effectiveLimit - r.actual))
    act(() => w.current.concludeBudgetMonth(prevMonth, curMonth, carryTo(carryovers)))
  }

  const effectiveOf = (w: W, month: string, categoryId: string) =>
    w.current.budgetStatusForMonth(RATES, month).find((r) => r.budget.categoryId === categoryId)
      ?.effectiveLimit

  it('eliminar un gasto devuelve el dinero a la cuenta', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '100'))
    const accountId = w.current.state.accounts[0].id
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '30',
        date: today,
      })
    })
    expect(balanceOf(w, accountId)).toBe(70)

    let res: ReturnType<typeof w.current.removeTransaction> | undefined
    act(() => {
      res = w.current.removeTransaction(w.current.state.transactions[0].id)
    })

    expect(res).toEqual({ ok: true })
    expect(w.current.state.transactions).toHaveLength(0)
    expect(balanceOf(w, accountId)).toBe(100)
  })

  it('eliminar el gasto de una compra devuelve el producto a pendiente y el dinero a la cuenta', async () => {
    const w = await setup()
    const { accId, txId } = buy(w)
    expect(balanceOf(w, accId)).toBe(960)

    let res: ReturnType<typeof w.current.removeTransaction> | undefined
    act(() => {
      res = w.current.removeTransaction(txId)
    })

    expect(res).toEqual({ ok: true })
    const item = w.current.state.shoppingItems[0]
    expect(item.purchased).toBe(false)
    expect(item.purchase).toBeUndefined()
    expect(item.categoryId).toBe('cat_food') // conserva su categoría para reconfirmar
    expect(balanceOf(w, accId)).toBe(1000)
  })

  it('no se puede eliminar un ingreso que ya se gastó: dejaría la cuenta en negativo', async () => {
    const w = await setup()
    act(() => w.current.addAccount('A', 'VES', '0'))
    const accountId = w.current.state.accounts[0].id
    act(() => {
      w.current.addTransaction({
        type: 'income',
        accountId,
        categoryId: 'cat_salary',
        amount: '100',
        date: today,
      })
    })
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '80',
        date: today,
      })
    })
    const income = w.current.state.transactions.find((t) => t.type === 'income')!

    let res: ReturnType<typeof w.current.removeTransaction> | undefined
    act(() => {
      res = w.current.removeTransaction(income.id)
    })

    expect(res).toEqual({ ok: false, reason: 'overdraw' })
    expect(w.current.state.transactions).toHaveLength(2)
    expect(balanceOf(w, accountId)).toBe(20)
  })

  it('eliminar un gasto de un mes concluido: «añadir extra» devuelve la diferencia al presupuesto', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '1000'))
    const accountId = w.current.state.accounts[0].id
    act(() => w.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '40',
        date: `${prevMonth}-15`,
      })
    })
    concludePrev(w)
    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(160) // 100 + 60 arrastrado
    const txId = w.current.state.transactions[0].id

    const plan = w.current.previewTransactionChange(txId, null, RATES)
    expect(plan.corrections).toHaveLength(1)
    expect(plan.corrections[0]).toMatchObject({ amount: 40, currency: 'VES', categoryName: 'Comida' })

    act(() => void w.current.removeTransaction(txId, { rates: RATES, addExtra: true }))

    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(200)
    expect(balanceOf(w, accountId)).toBe(1000)
  })

  it('eliminar un gasto de un mes concluido: «descartar» no toca el presupuesto', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '1000'))
    const accountId = w.current.state.accounts[0].id
    act(() => w.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '40',
        date: `${prevMonth}-15`,
      })
    })
    concludePrev(w)
    const txId = w.current.state.transactions[0].id

    act(() => void w.current.removeTransaction(txId, { rates: RATES, addExtra: false }))

    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(160)
    expect(w.current.state.transactions).toHaveLength(0)
    expect(balanceOf(w, accountId)).toBe(1000)
  })

  it('subir el monto de un gasto de un mes concluido quita la diferencia del extra', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '1000'))
    const accountId = w.current.state.accounts[0].id
    act(() => w.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '40',
        date: `${prevMonth}-15`,
      })
    })
    concludePrev(w)
    const txId = w.current.state.transactions[0].id

    const plan = w.current.previewTransactionChange(txId, { amount: '50' }, RATES)
    expect(plan.corrections[0]).toMatchObject({ amount: -10 })

    let res: ReturnType<typeof w.current.updateTransaction> | undefined
    act(() => {
      res = w.current.updateTransaction(txId, { amount: '50' }, { rates: RATES, addExtra: true })
    })

    expect(res).toEqual({ ok: true })
    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(150) // 160 − 10
    expect(balanceOf(w, accountId)).toBe(950)
  })

  it('cambiar la categoría de un gasto de un mes concluido mueve el extra entre presupuestos', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '1000'))
    const accountId = w.current.state.accounts[0].id
    act(() => w.current.setBudget('cat_food', prevMonth, '100', 'VES'))
    act(() => w.current.setBudget('cat_transport', prevMonth, '100', 'VES'))
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '40',
        date: `${prevMonth}-15`,
      })
    })
    concludePrev(w)
    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(160)
    expect(effectiveOf(w, curMonth, 'cat_transport')).toBe(200)
    const txId = w.current.state.transactions[0].id

    act(
      () =>
        void w.current.updateTransaction(
          txId,
          { categoryId: 'cat_transport' },
          { rates: RATES, addExtra: true }
        )
    )

    // Comida libera 40 y Transporte los gasta: el extra se mueve, el saldo no.
    expect(effectiveOf(w, curMonth, 'cat_food')).toBe(200)
    expect(effectiveOf(w, curMonth, 'cat_transport')).toBe(160)
    expect(balanceOf(w, accountId)).toBe(960)
  })

  it('el dinero del gasto de una compra no se edita; categoría y fecha sí, y el producto las sigue', async () => {
    const w = await setup()
    const { accId, itemId, txId } = buy(w)

    for (const patch of [{ amount: '99' }, { type: 'income' as const }]) {
      let res: ReturnType<typeof w.current.updateTransaction> | undefined
      act(() => {
        res = w.current.updateTransaction(txId, patch)
      })
      expect(res).toEqual({ ok: false, reason: 'locked' })
    }
    expect(balanceOf(w, accId)).toBe(960)

    const newDate = `${curMonth}-01`
    let res: ReturnType<typeof w.current.updateTransaction> | undefined
    act(() => {
      res = w.current.updateTransaction(txId, { categoryId: 'cat_health', date: newDate })
    })

    expect(res).toEqual({ ok: true })
    const item = w.current.state.shoppingItems.find((i) => i.id === itemId)!
    expect(item.categoryId).toBe('cat_health')
    expect(item.purchase?.date).toBe(newDate)
    expect(w.current.state.transactions[0].categoryId).toBe('cat_health')
    expect(balanceOf(w, accId)).toBe(960)
  })

  it('editar rechaza una categoría de otro tipo y no cambia nada', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '100'))
    const accountId = w.current.state.accounts[0].id
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '30',
        date: today,
      })
    })
    const txId = w.current.state.transactions[0].id

    let res: ReturnType<typeof w.current.updateTransaction> | undefined
    act(() => {
      res = w.current.updateTransaction(txId, { categoryId: 'cat_salary' }) // de ingreso
    })

    expect(res).toEqual({ ok: false, reason: 'invalid' })
    expect(w.current.state.transactions[0].categoryId).toBe('cat_food')
  })

  it('editar rechaza un monto que dejaría la cuenta en negativo', async () => {
    const w = await setup()
    act(() => w.current.addAccount('Efectivo', 'VES', '100'))
    const accountId = w.current.state.accounts[0].id
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId,
        categoryId: 'cat_food',
        amount: '30',
        date: today,
      })
    })
    const txId = w.current.state.transactions[0].id

    let res: ReturnType<typeof w.current.updateTransaction> | undefined
    act(() => {
      res = w.current.updateTransaction(txId, { amount: '150' })
    })

    expect(res).toEqual({ ok: false, reason: 'overdraw' })
    expect(w.current.state.transactions[0].amount).toBe('30')
    expect(balanceOf(w, accountId)).toBe(70)
  })

  it('eliminar un traspaso devuelve el dinero al origen y lo quita del destino', async () => {
    const w = await setup()
    act(() => w.current.addAccount('A', 'VES', '100'))
    act(() => w.current.addAccount('B', 'VES', '0'))
    const [a, b] = w.current.state.accounts.map((x) => x.id)
    act(() => {
      w.current.addTransfer({
        fromAccountId: a,
        toAccountId: b,
        fromAmount: '40',
        toAmount: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    })
    expect(balanceOf(w, a)).toBe(60)
    expect(balanceOf(w, b)).toBe(40)

    let res: ReturnType<typeof w.current.removeTransfer> | undefined
    act(() => {
      res = w.current.removeTransfer(w.current.state.transfers[0].id)
    })

    expect(res).toEqual({ ok: true })
    expect(balanceOf(w, a)).toBe(100)
    expect(balanceOf(w, b)).toBe(0)
  })

  it('no se puede eliminar un traspaso si el destino ya gastó ese dinero', async () => {
    const w = await setup()
    act(() => w.current.addAccount('A', 'VES', '100'))
    act(() => w.current.addAccount('B', 'VES', '0'))
    const [a, b] = w.current.state.accounts.map((x) => x.id)
    act(() => {
      w.current.addTransfer({
        fromAccountId: a,
        toAccountId: b,
        fromAmount: '40',
        toAmount: '40',
        rateSource: 'custom',
        rateValue: 0,
        date: today,
      })
    })
    act(() => {
      w.current.addTransaction({
        type: 'expense',
        accountId: b,
        categoryId: 'cat_food',
        amount: '30',
        date: today,
      })
    })

    let res: ReturnType<typeof w.current.removeTransfer> | undefined
    act(() => {
      res = w.current.removeTransfer(w.current.state.transfers[0].id)
    })

    expect(res).toEqual({ ok: false, reason: 'overdraw' })
    expect(w.current.state.transfers).toHaveLength(1)
    expect(balanceOf(w, b)).toBe(10)
  })
})
