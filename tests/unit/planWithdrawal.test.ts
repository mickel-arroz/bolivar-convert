import { describe, it, expect } from 'vitest'
import { computePlanMovable, computePlanWithdrawable, splitPlanTransfer } from '@/lib/wallet/compute'
import type { GoalContribution } from '@/hooks/useWallet'

let seq = 0
const gc = (goalId: string, amount: number, accountId?: string): GoalContribution => ({
  id: `gc${++seq}`,
  goalId,
  accountId,
  amount: String(amount),
  date: '2026-10-01',
  createdAt: '2026-10-01T00:00:00.000Z',
})

describe('computePlanWithdrawable', () => {
  it('es lo que esa cuenta aportó menos lo que ya retiró', () => {
    const contributions = [gc('p', 100, 'A'), gc('p', -30, 'A'), gc('p', 40, 'B'), gc('p', 25), gc('otro', 999, 'A')]

    expect(computePlanWithdrawable(contributions, 'p', 'A')).toBe(70)
    expect(computePlanWithdrawable(contributions, 'p', 'B')).toBe(40)
    expect(computePlanWithdrawable(contributions, 'p', 'C')).toBe(0)
  })
})

describe('splitPlanTransfer', () => {
  const contributions = [gc('p', 25), gc('p', 50, 'B'), gc('p', 100, 'A'), gc('q', 900, 'A')]

  it('saca primero de la cuenta que más aportó', () => {
    expect(splitPlanTransfer(contributions, 'p', 80)).toEqual([{ accountId: 'A', amount: 80 }])
    expect(splitPlanTransfer(contributions, 'p', 130)).toEqual([
      { accountId: 'A', amount: 100 },
      { accountId: 'B', amount: 30 },
    ])
  })

  it('el dinero sin cuenta no se puede mover', () => {
    expect(computePlanMovable(contributions, 'p')).toBe(150)
    expect(splitPlanTransfer(contributions, 'p', 150)).toHaveLength(2)
    expect(splitPlanTransfer(contributions, 'p', 150.01)).toBeNull()
  })

  it('rechaza cero o más de lo ahorrado, aunque otra cuenta esté en negativo', () => {
    expect(splitPlanTransfer([gc('p', 100, 'A'), gc('p', -40, 'B')], 'p', 80)).toBeNull()
    expect(splitPlanTransfer(contributions, 'p', 0)).toBeNull()
  })

  it('mueve todo pese a los decimales de punto flotante', () => {
    const tenths = [gc('p', 0.1, 'A'), gc('p', 0.2, 'A')]
    expect(splitPlanTransfer(tenths, 'p', 0.3)).toEqual([{ accountId: 'A', amount: 0.3 }])
  })
})
