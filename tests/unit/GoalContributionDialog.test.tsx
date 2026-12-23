import { fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { GoalContributionDialog } from '@/components/billetera/GoalContributionDialog'
import { formatMoney as rawFormatMoney } from '@/components/billetera/format'
import type { Account, Goal, GoalContribution, WalletApi } from '@/hooks/useWallet'

/** Como lo lee `toHaveTextContent`, que convierte el espacio de no separación en uno normal. */
const formatMoney = (...args: Parameters<typeof rawFormatMoney>) =>
  rawFormatMoney(...args).replace(/ /g, ' ')

const account = (id: string, name: string): Account => ({
  id,
  name,
  currency: 'USD',
  openingBalance: '500',
  icon: 'wallet',
  createdAt: '2026-01-01T00:00:00.000Z',
})

const plan: Goal = { id: 'p', name: 'Viaje', currency: 'USD', createdAt: '2026-01-01T00:00:00.000Z' }

const gc = (amount: number, accountId?: string): GoalContribution => ({
  id: `gc-${amount}-${accountId ?? 'none'}`,
  goalId: 'p',
  accountId,
  amount: String(amount),
  date: '2026-10-01',
  createdAt: '2026-10-01T00:00:00.000Z',
})

function renderDialog(accounts: Account[], contributions: GoalContribution[], goal: Goal = plan) {
  const saved = contributions.reduce((sum, c) => sum + Number(c.amount), 0)
  const wallet = {
    state: { accounts, goalContributions: contributions, goals: [goal], transactions: [], transfers: [] },
    accountFunds: accounts.map((a) => ({
      accountId: a.id,
      currency: 'USD',
      balance: 500,
      inGoals: 0,
      available: 500,
    })),
    goalBalances: [{ goalId: 'p', currency: 'USD', balance: saved }],
    moveToGoal: vi.fn(() => true),
  } as unknown as WalletApi
  render(<GoalContributionDialog open onOpenChange={vi.fn()} wallet={wallet} goal={goal} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Retirar' })[0])
}

const typeAmount = (value: string) => {
  const input = screen.getByText('Monto').closest('.flex-col')!.querySelector('input')!
  fireEvent.change(input, { target: { value } })
}
const submit = () => screen.getAllByRole('button', { name: 'Retirar' }).at(-1)!

describe('GoalContributionDialog — retirar', () => {
  it('muestra el tope de la cuenta elegida: solo lo que aportó', () => {
    renderDialog([account('A', 'Banco')], [gc(100, 'A'), gc(40, 'B')])

    expect(screen.getByTestId('plan-withdrawable')).toHaveTextContent(formatMoney(100, 'USD'))
    typeAmount('100')
    expect(submit()).toBeEnabled()
  })

  it('no deja retirar hacia una cuenta lo que aportó otra', () => {
    renderDialog([account('B', 'Otra')], [gc(100, 'A')])

    typeAmount('50')

    expect(screen.getByTestId('plan-withdrawable')).toHaveTextContent(formatMoney(0, 'USD'))
    expect(screen.getByText(/Supera lo que puedes retirar hacia esta cuenta/)).toBeInTheDocument()
    expect(submit()).toBeDisabled()
  })

  it('el dinero sin cuenta no se retira: pide asignarle una', () => {
    renderDialog([account('A', 'Banco')], [gc(100, 'A'), gc(25)])

    typeAmount('110')

    expect(screen.getByText(/no tienen cuenta/)).toHaveTextContent(formatMoney(25, 'USD'))
    expect(submit()).toBeDisabled()
  })
})

describe('GoalContributionDialog — restante para la meta', () => {
  it('con meta muestra cuánto falta, justo debajo de lo ahorrado', () => {
    renderDialog([account('A', 'Banco')], [gc(125, 'A')], { ...plan, target: '200' })

    expect(screen.getByTestId('plan-remaining')).toHaveTextContent(formatMoney(75, 'USD'))
  })

  it('con la meta cumplida dice «Meta alcanzada»', () => {
    renderDialog([account('A', 'Banco')], [gc(250, 'A')], { ...plan, target: '200' })

    expect(screen.queryByTestId('plan-remaining')).not.toBeInTheDocument()
    expect(screen.getByText('Meta alcanzada')).toBeInTheDocument()
  })

  it('sin meta no muestra el restante', () => {
    renderDialog([account('A', 'Banco')], [gc(125, 'A')])

    expect(screen.queryByText('Restante para la meta')).not.toBeInTheDocument()
  })
})

describe('GoalContributionDialog — mover', () => {
  const other: Goal = { ...plan, id: 'q', name: 'Moto' }
  const euros: Goal = { ...plan, id: 'e', name: 'Europa', currency: 'EUR' }

  const escape = (n: number) => formatMoney(n, 'USD').replace(/[.$]/g, '\\$&')

  function renderMove(goals: Goal[], contributions = [gc(100, 'A'), gc(25, 'B')]) {
    const moveToGoal = vi.fn(() => true)
    const wallet = {
      state: {
        accounts: [account('A', 'Banco'), account('B', 'Efectivo')],
        goalContributions: contributions,
        goals,
        transactions: [],
        transfers: [],
      },
      moveToGoal,
    } as unknown as WalletApi
    render(<GoalContributionDialog open onOpenChange={vi.fn()} wallet={wallet} goal={plan} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mover' }))
    return moveToGoal
  }
  const submitMove = () => screen.getAllByRole('button', { name: 'Mover' }).at(-1)!
  // Como en el navegador: pulsar un botón le quita el foco al campo.
  const moveAll = () => {
    ;(document.activeElement as HTMLElement).blur()
    fireEvent.click(screen.getByRole('button', { name: /Mover todo/ }))
  }

  it('mueve al otro plan, muestra el desglose y avisa de la moneda', () => {
    const moveToGoal = renderMove([plan, euros, other])
    typeAmount('110')

    expect(screen.getByText(/entre planes de la misma moneda/)).toBeInTheDocument()
    expect(screen.getByTestId('plan-transfer-parts')).toHaveTextContent(
      new RegExp(
        `Banco.*${escape(100)}.*Efectivo.*${escape(10)}.*Total a mover.*${escape(110)}`
      )
    )
    fireEvent.click(submitMove())
    expect(moveToGoal).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'transfer', goalId: 'p', toGoalId: 'q', amount: '110' })
    )
  })

  it('«Mover todo» llena el monto y sigue al plan de origen al invertir', () => {
    const moveToGoal = renderMove([plan, other], [gc(100, 'A'), { ...gc(7, 'A'), goalId: 'q' }])
    moveAll()
    expect(screen.getByDisplayValue('100')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Invertir los planes' }))
    expect(screen.getByDisplayValue('7')).toBeInTheDocument()

    fireEvent.click(submitMove())
    expect(moveToGoal).toHaveBeenCalledWith(expect.objectContaining({ goalId: 'q', toGoalId: 'p', amount: '7' }))
  })

  it('un monto escrito a mano no cambia al invertir', () => {
    renderMove([plan, other], [gc(100, 'A'), { ...gc(70, 'A'), goalId: 'q' }])
    moveAll()
    typeAmount('5')
    fireEvent.click(screen.getByRole('button', { name: 'Invertir los planes' }))
    expect(screen.getByDisplayValue('5')).toBeInTheDocument()
  })

  it('cada plan muestra lo ahorrado entre paréntesis', () => {
    renderMove([plan, other], [gc(100, 'A')])
    expect(screen.getByRole('combobox', { name: 'Desde el plan' })).toHaveTextContent(
      `Viaje(${formatMoney(100, 'USD')})`
    )
    expect(screen.getByRole('combobox', { name: 'Hacia el plan' })).toHaveTextContent(
      `Moto(${formatMoney(0, 'USD')})`
    )
  })

  it('invertir los planes cambia el origen y su tope', () => {
    renderMove([plan, other])
    typeAmount('10')
    expect(submitMove()).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Invertir los planes' }))

    expect(screen.getByText('El monto supera lo ahorrado en el plan.')).toBeInTheDocument()
    expect(submitMove()).toBeDisabled()
  })

  it('sin otro plan de la misma moneda lo explica', () => {
    renderMove([plan, euros])

    expect(screen.getByText(/Necesitas otro plan de ahorro activo/)).toBeInTheDocument()
    expect(submitMove()).toBeDisabled()
  })
})
