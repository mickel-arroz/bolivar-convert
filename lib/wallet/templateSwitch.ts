import type { CurrencyId } from '@/constants/currencies'
import type { Budget, WalletState } from '@/hooks/useWallet'
import type { Rates } from '@/constants/rates'
import { monthKey, normalize, parseAmount, parseSigned } from '@/lib/wallet/compute'

const EPS = 0.005

/** Marca de «mes concluido» de una plantilla. Las antiguas son solo el mes y valen para todas. */
export const concludedKey = (templateId: string, month: string) => `${templateId}:${month}`

export function isMonthConcluded(concluded: readonly string[], templateId: string, month: string): boolean {
  return concluded.includes(month) || concluded.includes(concludedKey(templateId, month))
}

/** Si alguna plantilla, la que sea, ya concluyó el mes. */
export function isMonthConcludedByAny(concluded: readonly string[], month: string): boolean {
  return concluded.some((k) => k === month || k.endsWith(`:${month}`))
}

/**
 * Si el arrastre del mes ya quedó fijo para la plantilla activa: lo concluyó ella, o lo
 * concluyó otra y ella no tiene presupuestos de ese mes, así que nunca lo concluirá.
 */
export function isCarryFixed(
  s: Pick<WalletState, 'budgets' | 'concludedMonths' | 'activeBudgetTemplateId'>,
  month: string
): boolean {
  const tid = s.activeBudgetTemplateId
  if (isMonthConcluded(s.concludedMonths, tid, month)) return true
  return (
    isMonthConcludedByAny(s.concludedMonths, month) &&
    !s.budgets.some((b) => b.templateId === tid && b.month === month)
  )
}

/**
 * Presupuestos con que una plantilla trabaja en `month`: los que ya tiene o, si no tiene
 * ninguno, los estimados de su último mes anterior, sin extra.
 */
export function templateBudgets(
  budgets: readonly Budget[],
  templateId: string,
  month: string
): Pick<Budget, 'categoryId' | 'limit' | 'currency'>[] {
  const own = budgets.filter((b) => b.templateId === templateId && b.month <= month)
  const last = own.reduce((max, b) => (b.month > max ? b.month : max), '')
  return own.filter((b) => b.month === last)
}

export interface SwitchSource {
  /** `extra`: arrastre que se puede mover. `spent`: gasto cuya categoría no está en la plantilla nueva. */
  kind: 'extra' | 'spent'
  categoryId: string
  currency: CurrencyId
  /** Extra con signo, o lo gastado (positivo). */
  amount: number
}

export interface TemplateSwitchPlan {
  sources: SwitchSource[]
  destinations: { categoryId: string; currency: CurrencyId }[]
  /** Hay gastos por repartir que no se pudieron convertir. */
  ratesMissing: boolean
}

/**
 * Qué hay que decidir al pasar de la plantilla activa a otra. Los gastos reales de una
 * categoría que también está en la nueva no aparecen: ahí se cuentan solos.
 */
export function planTemplateSwitch(
  s: WalletState,
  toTemplateId: string,
  month: string,
  rates: Rates
): TemplateSwitchPlan {
  const destinations = templateBudgets(s.budgets, toTemplateId, month).map(({ categoryId, currency }) => ({
    categoryId,
    currency,
  }))
  const inTarget = new Set(destinations.map((d) => d.categoryId))
  const active = s.budgets.filter((b) => b.templateId === s.activeBudgetTemplateId && b.month === month)

  const extras: SwitchSource[] = active.map((b) => ({
    kind: 'extra',
    categoryId: b.categoryId,
    currency: b.currency,
    amount: parseSigned(b.carryover) - parseSigned(b.carriedDeficit),
  }))

  // Categorías cuyo gasto cuenta hoy en la plantilla activa: las suyas y las que ya se le repartieron.
  const counted = new Map<string, CurrencyId>(active.map((b) => [b.categoryId, b.currency]))
  for (const bt of s.budgetTransfers) {
    if (bt.toTemplateId !== s.activeBudgetTemplateId || bt.month !== month) continue
    if (parseAmount(bt.spent) > 0 && !counted.has(bt.fromCategoryId)) counted.set(bt.fromCategoryId, bt.currency)
  }

  let ratesMissing = false
  const accountCurrency = new Map(s.accounts.map((a) => [a.id, a.currency]))
  const spent: SwitchSource[] = []
  for (const [categoryId, currency] of counted) {
    if (inTarget.has(categoryId)) continue
    let amount = 0
    for (const tx of s.transactions) {
      if (tx.type !== 'expense' || tx.categoryId !== categoryId || monthKey(tx.date) !== month) continue
      const from = accountCurrency.get(tx.accountId)
      if (!from) continue
      const raw = parseAmount(tx.amount)
      const value = normalize(raw, from, currency, rates, s.statsRateSource)
      if (raw > 0 && value <= 0) ratesMissing = true
      amount += value
    }
    spent.push({ kind: 'spent', categoryId, currency, amount })
  }

  return {
    sources: [...extras, ...spent].filter((x) => Math.abs(x.amount) > EPS),
    destinations,
    ratesMissing,
  }
}
