/* eslint-disable @typescript-eslint/no-explicit-any */
import { renderHook, act, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useWallet, DEFAULT_BUDGET_TEMPLATE_ID as A } from '@/hooks/useWallet'
import { planTemplateSwitch } from '@/lib/wallet/templateSwitch'
import type { Rates } from '@/constants/rates'

vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response)
)

const RATES: Rates = { bcvUsd: '40', bcvEur: '45', binanceUsdAvg: '42', lastUpdate: '2026-06-25' }
const month = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }).slice(0, 7)
const [y, m] = month.split('-').map(Number)
const prevMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`

async function setup() {
  const { result } = renderHook(() => useWallet())
  await waitFor(() => expect(result.current.isMounted).toBe(true))
  const w = () => result.current
  act(() => {
    w().addAccount('Banco', 'VES', '1000')
  })
  let B = ''
  act(() => {
    B = w().addBudgetTemplate({ name: 'B' })
  })
  return {
    w,
    B,
    budget: (categoryId: string, limit: string, extra = '0', templateId = A, mm = month) =>
      act(() => w().setBudget(categoryId, mm, limit, 'VES', extra, templateId)),
    spend: (categoryId: string, amount: string, mm = month) =>
      act(() => {
        w().addTransaction({
          type: 'expense',
          accountId: w().state.accounts[0].id,
          categoryId,
          amount,
          date: `${mm}-01`,
        } as any)
      }),
    row: (categoryId: string, mm = month) =>
      w().budgetStatusForMonth(RATES, mm).find((r) => r.budget.categoryId === categoryId),
    plan: (to: string) => planTemplateSwitch(w().state, to, month, RATES),
    /** Activa `to` pasando cada extra entero a su misma categoría, como propone el modal. */
    switchTo: (to: string, spentTo?: string) => {
      const { sources } = planTemplateSwitch(w().state, to, month, RATES)
      act(() =>
        w().applyBudgetTemplate(
          to,
          month,
          sources.flatMap((s) => {
            const toCategoryId = s.kind === 'extra' ? s.categoryId : spentTo
            if (!toCategoryId) return []
            return [
              {
                fromCategoryId: s.categoryId,
                toCategoryId,
                extra: s.kind === 'extra' ? s.amount : 0,
                spent: s.kind === 'spent' ? s.amount : 0,
                currency: s.currency,
              },
            ]
          })
        )
      )
    },
  }
}

describe('cambiar de plantilla de presupuesto', () => {
  beforeEach(() => localStorage.clear())

  it('un gasto de una categoría común cuenta una sola vez, aunque se vaya y se vuelva', async () => {
    const t = await setup()
    t.budget('cat_food', '200', '30')
    t.budget('cat_food', '100', '0', t.B)
    t.spend('cat_food', '40')
    expect(t.plan(t.B).sources).toEqual([
      { kind: 'extra', categoryId: 'cat_food', currency: 'VES', amount: 30 },
    ])

    for (let i = 0; i < 2; i++) {
      t.switchTo(t.B)
      expect(t.row('cat_food')).toMatchObject({ actual: 40, carryover: 30, limit: 100 })
      t.switchTo(A)
      expect(t.row('cat_food')).toMatchObject({ actual: 40, carryover: 30, limit: 200 })
    }
  })

  it('el gasto de una categoría que no está en la nueva se reparte, y al volver cuenta en la suya', async () => {
    const t = await setup()
    t.budget('cat_transport', '100')
    t.budget('cat_food', '100', '0', t.B)
    t.spend('cat_transport', '40')
    expect(t.plan(t.B).sources).toMatchObject([{ kind: 'spent', categoryId: 'cat_transport', amount: 40 }])

    t.switchTo(t.B, 'cat_food')
    expect(t.row('cat_food')?.actual).toBe(40)

    expect(t.plan(A).sources).toEqual([])
    t.switchTo(A)
    expect(t.row('cat_transport')?.actual).toBe(40)

    t.spend('cat_transport', '10')
    t.switchTo(t.B, 'cat_food')
    expect(t.row('cat_food')?.actual).toBe(50)
  })

  it('un traspaso antiguo deja de contar doble si la categoría de origen está en la plantilla', async () => {
    const t = await setup()
    t.budget('cat_food', '100', '0', t.B)
    t.spend('cat_food', '40')
    act(() =>
      t.w().applyBudgetTemplate(t.B, month, [
        { fromCategoryId: 'cat_food', toCategoryId: 'cat_food', extra: 0, spent: 40, currency: 'VES' },
      ])
    )
    expect(t.row('cat_food')?.actual).toBe(40)
  })

  it('el extra que no se mueve se queda en la plantilla anterior', async () => {
    const t = await setup()
    t.budget('cat_food', '200', '30')
    t.budget('cat_food', '100', '0', t.B)
    act(() => t.w().applyBudgetTemplate(t.B, month, []))
    expect(t.row('cat_food')?.carryover).toBe(0)
    act(() => t.w().applyBudgetTemplate(A, month, []))
    expect(t.row('cat_food')?.carryover).toBe(30)
  })

  it('no toca cuentas, movimientos, planes ni compras', async () => {
    const t = await setup()
    t.budget('cat_food', '200', '30')
    t.budget('cat_food', '100', '0', t.B)
    t.spend('cat_food', '40')
    act(() => {
      t.w().addShoppingList('Mercado')
    })
    const rest = () => {
      const s = t.w().state
      return [s.accounts, s.transactions, s.transfers, s.goals, s.goalContributions, s.shoppingLists, s.shoppingItems]
    }
    const before = structuredClone(rest())
    t.switchTo(t.B)
    expect(rest()).toEqual(before)
  })

  it('cada plantilla concluye su mes, y al volver no queda vacía', async () => {
    const t = await setup()
    t.budget('cat_food', '200', '0', A, prevMonth)
    t.budget('cat_food', '100', '0', t.B, prevMonth)
    t.spend('cat_food', '40', prevMonth)
    const conclude = (amount: number) =>
      act(() => {
        t.w().concludeBudgetMonth(prevMonth, month, [
          { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_food' }, amount },
        ])
      })

    t.switchTo(t.B)
    expect(t.row('cat_food')).toMatchObject({ limit: 100, carryover: 0 })
    conclude(60)
    expect(t.w().state.concludedMonths).toEqual([`${t.B}:${prevMonth}`])
    expect(t.row('cat_food')).toMatchObject({ limit: 100, carryover: 60 })

    act(() => t.w().applyBudgetTemplate(A, month, []))
    expect(t.row('cat_food')).toMatchObject({ limit: 200, carryover: 0 })
    conclude(160)
    expect(t.row('cat_food')).toMatchObject({ limit: 200, carryover: 160 })
    expect(t.w().state.concludedMonths).toEqual([`${t.B}:${prevMonth}`, `${A}:${prevMonth}`])

    act(() => t.w().applyBudgetTemplate(t.B, month, []))
    expect(t.row('cat_food')).toMatchObject({ limit: 100, carryover: 60 })
  })
})
