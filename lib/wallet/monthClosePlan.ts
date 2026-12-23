import type { CurrencyId } from '@/constants/currencies'
import { OVERDRAW_EPS, parseAmount } from './compute'
import type { CloseDestination, CloseMode } from './monthClose'

/** Destino de un Tramo en el selector: 'cat:<id>', 'goal:<id>' o 'none' (descartar). */
export const NONE = 'none'

export interface Tramo {
  dest: string
  value: string
  /** Cuenta de la que sale, si va a un plan de ahorro. */
  accountId?: string
}

export interface RowPlan {
  mode: CloseMode
  tramos: Tramo[]
}

/** Un presupuesto que se concluye, con su sobrante (+) o déficit (−). */
export interface CloseRow {
  categoryId: string
  name: string
  icon: string
  color?: string
  currency: CurrencyId
  /** Estimado del mes que se concluye. */
  limit: number
  remaining: number
}

export const isGoalDest = (dest: string) => dest.startsWith('goal:')
export const isCategoryDest = (dest: string) => dest.startsWith('cat:')
/** El id de la categoría o plan al que apunta un destino. */
export const destId = (dest: string) => dest.slice(dest.indexOf(':') + 1)

export const defaultPlan = (categoryId: string): RowPlan => ({
  mode: 'percent',
  tramos: [{ dest: `cat:${categoryId}`, value: '100' }],
})

export const isDefaultPlan = (plan: RowPlan, categoryId: string) =>
  plan.tramos.length === 1 &&
  plan.tramos[0].dest === `cat:${categoryId}` &&
  plan.mode === 'percent' &&
  parseAmount(plan.tramos[0].value) === 100

export function toDestination({ dest, accountId }: Tramo): CloseDestination {
  if (isCategoryDest(dest)) return { kind: 'category', categoryId: destId(dest) }
  if (isGoalDest(dest)) return { kind: 'goal', goalId: destId(dest), accountId: accountId ?? '' }
  return { kind: 'discard' }
}

export const tramoValues = (plan: RowPlan) => plan.tramos.map((t) => parseAmount(t.value))

/** Lo que el cierre saca de cada cuenta hacia planes de ahorro, sumando todas las filas. */
export function accountDebits(
  plans: readonly RowPlan[],
  splits: readonly (readonly number[] | null)[]
): Map<string, number> {
  const debits = new Map<string, number>()
  plans.forEach((plan, i) =>
    plan.tramos.forEach((t, j) => {
      const amount = splits[i]?.[j]
      if (!amount || !t.accountId || !isGoalDest(t.dest)) return
      debits.set(t.accountId, (debits.get(t.accountId) ?? 0) + amount)
    })
  )
  return debits
}

/** Cuentas a las que el cierre les saca más de su Disponible. */
export function overdrawnAccounts(
  debits: ReadonlyMap<string, number>,
  available: ReadonlyMap<string, number>
): Set<string> {
  return new Set(
    [...debits]
      .filter(([id, amount]) => amount - (available.get(id) ?? 0) > OVERDRAW_EPS)
      .map(([id]) => id)
  )
}
