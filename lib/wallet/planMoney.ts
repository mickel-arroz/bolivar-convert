import type { AccountFunds, GoalContribution, WalletState } from '@/hooks/useWallet'
import { computeAccountFunds, OVERDRAW_EPS, parseSigned } from './compute'

/**
 * **Dinero sin cuenta**: lo que un plan tiene sin que ninguna cuenta lo respalde. Solo
 * queda de datos anteriores a que cada aporte exigiera cuenta; hay que asignarlo o quitarlo.
 */
export function computeLooseMoney(
  contributions: readonly GoalContribution[],
  goalId: string
): number {
  const loose = contributions.reduce(
    (sum, c) => (c.goalId === goalId && !c.accountId ? sum + parseSigned(c.amount) : sum),
    0
  )
  return loose > OVERDRAW_EPS ? loose : 0
}

/**
 * Resuelve `amount` del Dinero sin cuenta de un plan: lo pasa a `accountId`, o lo quita del
 * plan si es `null`. Un aporte que solo se resuelve en parte se divide en dos.
 */
export function resolveLooseMoney(
  contributions: readonly GoalContribution[],
  goalId: string,
  accountId: string | null,
  amount: number,
  newId: () => string
): GoalContribution[] {
  let remaining = amount
  return contributions.flatMap((c) => {
    const value = parseSigned(c.amount)
    if (c.goalId !== goalId || c.accountId || value <= 0 || remaining <= OVERDRAW_EPS) return [c]
    const part = Math.min(value, remaining)
    remaining -= part
    const rest = value - part
    if (rest <= OVERDRAW_EPS) return accountId ? [{ ...c, accountId }] : []
    const kept = { ...c, amount: String(rest) }
    return accountId ? [kept, { ...c, id: newId(), accountId, amount: String(part) }] : [kept]
  })
}

/** La moneda de una cuenta no cambia si ya tiene dinero registrado en ella. */
export const isAccountCurrencyLocked = (
  s: Pick<WalletState, 'transactions' | 'transfers' | 'goalContributions'>,
  accountId: string
): boolean =>
  s.transactions.some((t) => t.accountId === accountId) ||
  s.transfers.some((t) => t.fromAccountId === accountId || t.toAccountId === accountId) ||
  s.goalContributions.some((c) => c.accountId === accountId)

export const isGoalCurrencyLocked = (
  s: Pick<WalletState, 'goalContributions'>,
  goalId: string
): boolean => s.goalContributions.some((c) => c.goalId === goalId)

/** Qué hacer con lo que una cuenta tiene En planes antes de eliminarla. */
export type AccountPlanMoney = { kind: 'reassign'; accountId: string } | { kind: 'remove' }

export interface AccountRemovalPreview {
  /** Cómo queda la billetera sin la cuenta. */
  next: WalletState
  /** Las cifras de las demás cuentas en ese estado. */
  funds: AccountFunds[]
  /** Lo que la cuenta tiene en cada plan activo. */
  plans: { goalId: string; amount: number }[]
  /** Otras cuentas que quedarían en negativo, y cuánto les faltaría. */
  shortfalls: { accountId: string; missing: number }[]
}

/**
 * Elimina una cuenta con sus movimientos y traspasos, y resuelve su dinero En planes. Lo que
 * aportó a planes completados se va con ella: ese dinero ya se gastó, y el gasto también.
 */
export function previewAccountRemoval(
  s: WalletState,
  id: string,
  planMoney: AccountPlanMoney
): AccountRemovalPreview {
  const completed = new Set(s.goals.filter((g) => g.completedAt).map((g) => g.id))
  const byPlan = new Map<string, number>()
  for (const c of s.goalContributions) {
    if (c.accountId !== id || completed.has(c.goalId)) continue
    byPlan.set(c.goalId, (byPlan.get(c.goalId) ?? 0) + parseSigned(c.amount))
  }

  const dropped = new Set(s.transactions.filter((t) => t.accountId === id).map((t) => t.id))
  const next: WalletState = {
    ...s,
    accounts: s.accounts.filter((a) => a.id !== id),
    transactions: s.transactions.filter((t) => t.accountId !== id),
    transfers: s.transfers.filter((t) => t.fromAccountId !== id && t.toAccountId !== id),
    goalContributions: s.goalContributions.flatMap((c) => {
      if (c.accountId !== id) return [c]
      if (planMoney.kind === 'remove' || completed.has(c.goalId)) return []
      return [{ ...c, accountId: planMoney.accountId }]
    }),
    shoppingItems: s.shoppingItems.map((it) =>
      it.purchase && (it.purchase.accountId === id || dropped.has(it.purchase.transactionId))
        ? { ...it, purchased: false, purchase: undefined }
        : it
    ),
  }

  const before = new Map(computeAccountFunds(s).map((f) => [f.accountId, f.available]))
  const funds = computeAccountFunds(next)
  const shortfalls = funds
    .filter(
      (f) =>
        f.available < -OVERDRAW_EPS &&
        f.available < (before.get(f.accountId) ?? 0) - OVERDRAW_EPS
    )
    .map((f) => ({ accountId: f.accountId, missing: -f.available }))

  return {
    next,
    funds,
    plans: [...byPlan]
      .filter(([, amount]) => amount > OVERDRAW_EPS)
      .map(([goalId, amount]) => ({ goalId, amount })),
    shortfalls,
  }
}
