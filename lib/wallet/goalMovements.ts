import type { Goal, GoalContribution } from '@/hooks/useWallet'
import { parseSigned } from './compute'

/** Nota del aporte que deja el sobrante de un presupuesto al concluir el mes. */
export const BUDGET_SURPLUS_NOTE = 'Extra de presupuesto'

/** Un aporte sin `movementId` (anterior a los movimientos) es su propio movimiento. */
export const movementIdOf = (c: Pick<GoalContribution, 'id' | 'movementId'>): string =>
  c.movementId ?? c.id

/** Aportes que siguen apartando dinero: los de un plan completado ya se gastaron. */
export function activeContributions(
  goals: readonly Pick<Goal, 'id' | 'completedAt'>[],
  contributions: readonly GoalContribution[]
): GoalContribution[] {
  const completed = new Set(goals.filter((g) => g.completedAt).map((g) => g.id))
  if (completed.size === 0) return [...contributions]
  return contributions.filter((c) => !completed.has(c.goalId))
}

/** Un aporte o retiro de un plan tal como se ve en Movimientos. */
export interface AccountGoalMovement {
  id: string
  goalId: string
  accountId: string
  direction: 'in' | 'out'
  /** Total movido, positivo: lo de la cuenta más lo que llegó sin cuenta (en un retiro). */
  amount: number
  /** Parte de un retiro que llegó al plan sin cuenta: entró a la cuenta como ingreso. */
  unattributed: number
  note?: string
  date: string
  createdAt: string
}

/** Dinero que pasó de un plan (`goalId`) a otro (`toGoalId`) sin pasar por una cuenta. */
export interface PlanTransferMovement {
  id: string
  goalId: string
  toGoalId: string
  direction: 'transfer'
  amount: number
  /** Uno de los dos planes está completado: no se puede editar ni eliminar. */
  locked: boolean
  note?: string
  date: string
  createdAt: string
}

export type GoalMovement = AccountGoalMovement | PlanTransferMovement

/** Si las partes de un movimiento son de dos planes, es un Movimiento entre planes. */
export const isPlanTransfer = (parts: readonly Pick<GoalContribution, 'goalId'>[]): boolean =>
  parts.some((p) => p.goalId !== parts[0].goalId)

/**
 * Agrupa los aportes por movimiento. Solo son movimientos los que tocan una cuenta o van
 * de un plan a otro: el sobrante que llega al concluir un mes no sale de ninguna. Los de
 * un plan completado no se muestran (su dinero ya es el gasto «Planes de ahorro»), salvo
 * que el otro plan del movimiento siga activo.
 */
export function buildGoalMovements(
  goals: readonly Pick<Goal, 'id' | 'completedAt'>[],
  contributions: readonly GoalContribution[]
): GoalMovement[] {
  const groups = new Map<string, GoalContribution[]>()
  for (const c of contributions) {
    const id = movementIdOf(c)
    groups.set(id, [...(groups.get(id) ?? []), c])
  }
  const completed = new Set(goals.filter((g) => g.completedAt).map((g) => g.id))
  const movements: GoalMovement[] = []
  for (const [id, parts] of groups) {
    if (parts.every((p) => completed.has(p.goalId))) continue
    if (isPlanTransfer(parts)) {
      const outgoing = parts.filter((p) => parseSigned(p.amount) < 0)
      const incoming = parts.find((p) => parseSigned(p.amount) > 0)
      if (outgoing.length === 0 || !incoming) continue
      movements.push({
        id,
        goalId: outgoing[0].goalId,
        toGoalId: incoming.goalId,
        direction: 'transfer',
        amount: outgoing.reduce((sum, p) => sum - parseSigned(p.amount), 0),
        locked: parts.some((p) => completed.has(p.goalId)),
        note: incoming.note,
        date: incoming.date,
        createdAt: incoming.createdAt,
      })
      continue
    }
    const withAccount = parts.find((p) => p.accountId)
    if (!withAccount) continue
    const total = parts.reduce((sum, p) => sum + parseSigned(p.amount), 0)
    const unattributed = parts
      .filter((p) => !p.accountId)
      .reduce((sum, p) => sum + Math.abs(parseSigned(p.amount)), 0)
    movements.push({
      id,
      goalId: withAccount.goalId,
      accountId: withAccount.accountId!,
      direction: total < 0 ? 'out' : 'in',
      amount: Math.abs(total),
      unattributed,
      note: withAccount.note,
      date: withAccount.date,
      createdAt: withAccount.createdAt,
    })
  }
  return movements
}
