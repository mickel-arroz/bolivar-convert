import { fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { GoalDeleteDialog } from '@/components/billetera/GoalDeleteDialog'
import type { Goal, GoalContribution, WalletApi } from '@/hooks/useWallet'

const goal: Goal = { id: 'g1', name: 'Moto', currency: 'USD', createdAt: '2026-09-01T00:00:00.000Z' }

const contribution = (amount: string, accountId?: string): GoalContribution => ({
  id: `c${amount}${accountId ?? ''}`,
  goalId: 'g1',
  accountId,
  amount,
  date: '2026-09-01',
  createdAt: '2026-09-01T00:00:00.000Z',
})

function renderDialog(contributions: GoalContribution[]) {
  const wallet = {
    state: {
      goalContributions: contributions,
      accounts: [
        { id: 'a1', name: 'Zelle', currency: 'USD', openingBalance: '0', icon: 'wallet', createdAt: '' },
        { id: 'a2', name: 'Efectivo', currency: 'USD', openingBalance: '0', icon: 'wallet', createdAt: '' },
      ],
    },
    removeGoal: vi.fn(),
    moveToGoal: vi.fn(),
  } as unknown as WalletApi
  const onOpenChange = vi.fn()
  render(<GoalDeleteDialog goal={goal} onOpenChange={onOpenChange} wallet={wallet} />)
  return { wallet, onOpenChange }
}

describe('GoalDeleteDialog', () => {
  it('dice cuánto vuelve a «Disponible» de cada cuenta', () => {
    renderDialog([contribution('100', 'a1'), contribution('-20', 'a1'), contribution('50', 'a2')])

    expect(screen.getByText('Vuelve a «Disponible»')).toBeInTheDocument()
    expect(screen.getByText('Zelle').nextElementSibling).toHaveTextContent('$ 80.00')
    expect(screen.getByText('Efectivo').nextElementSibling).toHaveTextContent('$ 50.00')
    expect(screen.queryByText(/no tienen cuenta/)).not.toBeInTheDocument()
  })

  it('sin dinero sin cuenta, eliminar borra el plan directo', () => {
    const { wallet } = renderDialog([contribution('100', 'a1')])

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(wallet.removeGoal).toHaveBeenCalledWith('g1')
    expect(wallet.moveToGoal).not.toHaveBeenCalled()
  })

  it('el dinero sin cuenta solo se quita del plan', () => {
    const { wallet } = renderDialog([contribution('100', 'a1'), contribution('30')])

    expect(screen.getByText(/no tienen cuenta/)).toHaveTextContent('$ 30.00')
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(wallet.moveToGoal).not.toHaveBeenCalled()
    expect(wallet.removeGoal).toHaveBeenCalledWith('g1')
  })
})
