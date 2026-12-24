'use client'

import { useEffect, useMemo, useState } from 'react'
import { Goal, GoalMoveParams, WalletApi } from '@/hooks/useWallet'
import { getCurrency } from '@/constants/currencies'
import { getAccountIcon } from '@/constants/walletCategories'
import { CheckIcon, TransferIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { notify } from '@/lib/notify'
import {
  computeAccountFunds,
  computePlanMovable,
  computePlanWithdrawable,
  OVERDRAW_EPS,
  parseAmount,
  parseSigned,
  splitPlanTransfer,
} from '@/lib/wallet/compute'
import { buildGoalMovements, movementIdOf } from '@/lib/wallet/goalMovements'
import { isGoalReached } from '@/lib/wallet/goalOrder'
import { round2 } from '@/lib/wallet/monthClose'
import { computeLooseMoney } from '@/lib/wallet/planMoney'
import { AccountSelect } from './AccountSelect'
import { Field, AmountField } from './fields'
import { formatMoney, todayInputValue } from './format'
import { mutationError } from './mutationMessages'

interface GoalContributionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
  /** Plan que abre la modal para un movimiento nuevo. */
  goal?: Goal | null
  /** Movimiento que se edita: permite cambiar también la cuenta y los planes. */
  editingMovementId?: string | null
}

type Direction = 'in' | 'out' | 'transfer'

const SUBMIT_LABEL: Record<Direction, string> = { in: 'Aportar', out: 'Retirar', transfer: 'Mover' }

function PlanSelect({
  label,
  goals,
  savedIn,
  value,
  onChange,
}: {
  label: string
  goals: Goal[]
  /** Lo ahorrado en un plan, entre paréntesis junto a su nombre. */
  savedIn: (goalId: string) => number
  value: string
  onChange: (id: string) => void
}) {
  const option = (g: Goal) => {
    const Icon = getAccountIcon(g.icon)
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0" style={g.color ? { color: g.color } : undefined} />
        <span className="truncate">{g.name}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          ({formatMoney(savedIn(g.id), g.currency)})
        </span>
      </span>
    )
  }
  return (
    <Select value={value} onValueChange={(v) => onChange(v as string)}>
      <SelectTrigger aria-label={label}>
        <SelectValue>
          {(val) => {
            const g = goals.find((x) => x.id === val)
            return g ? option(g) : <span className="text-muted-foreground">Selecciona un plan</span>
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {goals.map((g) => (
          <SelectItem key={g.id} value={g.id}>
            {option(g)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function GoalContributionDialog({
  open,
  onOpenChange,
  wallet,
  goal: goalProp = null,
  editingMovementId = null,
}: GoalContributionDialogProps) {
  const { state, moveToGoal, updateGoalMovement } = wallet
  const [direction, setDirection] = useState<Direction>('in')
  const [goalId, setGoalId] = useState('')
  const [toGoalId, setToGoalId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [amount, setAmount] = useState('')
  // «Mover todo» sigue al plan de origen: el monto sale de lo que ese plan puede mover.
  const [moveAll, setMoveAll] = useState(false)
  const [date, setDate] = useState(todayInputValue())
  const [note, setNote] = useState('')

  const editing = useMemo(
    () =>
      editingMovementId
        ? buildGoalMovements(state.goals, state.goalContributions).find((m) => m.id === editingMovementId)
        : undefined,
    [editingMovementId, state.goals, state.goalContributions]
  )

  // Al editar, todo se valida como si el movimiento original no existiera.
  const base = useMemo(
    () =>
      editingMovementId
        ? {
            contributions: state.goalContributions.filter((c) => movementIdOf(c) !== editingMovementId),
            transactions: state.transactions.filter((t) => t.goalMovementId !== editingMovementId),
          }
        : { contributions: state.goalContributions, transactions: state.transactions },
    [editingMovementId, state.goalContributions, state.transactions]
  )

  useEffect(() => {
    if (!open) return
    /* eslint-disable react-hooks/set-state-in-effect */
    if (editing) {
      setDirection(editing.direction)
      setMoveAll(false)
      setGoalId(editing.goalId)
      setToGoalId(editing.direction === 'transfer' ? editing.toGoalId : '')
      setAccountId(editing.direction === 'transfer' ? '' : editing.accountId)
      setAmount(String(editing.amount))
      setDate(editing.date)
      setNote(editing.note ?? '')
    } else {
      setDirection('in')
      setGoalId(goalProp?.id ?? '')
      setToGoalId('')
      setAccountId(state.accounts.find((a) => a.currency === goalProp?.currency)?.id ?? '')
      setAmount('')
      setMoveAll(false)
      setDate(todayInputValue())
      setNote('')
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    // Solo al abrir: los cambios del monedero con la modal abierta no reinician el formulario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingMovementId])

  const goal = state.goals.find((g) => g.id === goalId) ?? goalProp
  const eligibleAccounts = useMemo(
    () => (goal ? state.accounts.filter((a) => a.currency === goal.currency) : []),
    [goal, state.accounts]
  )
  const eligibleGoals = useMemo(
    () =>
      state.goals.filter((g) => !g.completedAt && g.currency === goal?.currency),
    [state.goals, goal]
  )

  // El **Disponible** de cada cuenta: lo apartado en planes no se puede gastar sin
  // retirarlo antes, así que es contra esta cifra que se valida el débito (ADR 0002).
  const availableByAccount = useMemo(
    () =>
      new Map(
        computeAccountFunds({
          accounts: state.accounts,
          transactions: base.transactions,
          transfers: state.transfers,
          goalContributions: base.contributions,
          goals: state.goals,
        }).map((f) => [f.accountId, f.available])
      ),
    [state.accounts, state.transfers, state.goals, base]
  )

  if (!goal || (editingMovementId && !editing)) return null

  const savedIn = (id: string) =>
    base.contributions
      .filter((c) => c.goalId === id)
      .reduce((sum, c) => sum + parseSigned(c.amount), 0)
  const goalBalance = savedIn(goal.id)
  const target = parseAmount(goal.target)
  const movable = computePlanMovable(base.contributions, goal.id)
  const movingAll = direction === 'transfer' && moveAll
  const amountNum = movingAll ? movable : parseAmount(amount)
  const shownAmount = movingAll ? (movable > 0 ? String(round2(movable)) : '') : amount
  const loose = computeLooseMoney(base.contributions, goal.id)
  const accountAvailable = availableByAccount.get(accountId) ?? 0
  const overAccount = direction === 'in' && amountNum > accountAvailable
  const withdrawable = Math.max(0, computePlanWithdrawable(base.contributions, goal.id, accountId))
  const overGoal = direction === 'out' && amountNum - withdrawable > OVERDRAW_EPS
  const accountOk = eligibleAccounts.some((a) => a.id === accountId)
  const toGoal = eligibleGoals.find((g) => g.id === toGoalId && g.id !== goal.id)
  const transferParts =
    direction === 'transfer' ? splitPlanTransfer(base.contributions, goal.id, amountNum) : null
  const overPlan = direction === 'transfer' && amountNum > 0 && !transferParts
  const canSubmit =
    amountNum > 0 &&
    !!date &&
    (direction === 'transfer'
      ? !!toGoal && !!transferParts
      : accountOk && !overAccount && !overGoal)

  const changeDirection = (next: Direction) => {
    setDirection(next)
    const originId = goalProp?.id ?? goal.id
    setGoalId(originId)
    setToGoalId(next === 'transfer' ? (eligibleGoals.find((g) => g.id !== originId)?.id ?? '') : '')
  }

  // Al salir del campo se reescribe el monto redondeado: eso no cuenta como un monto propio.
  const changeAmount = (value: string) => {
    if (movingAll && value === shownAmount) return
    setMoveAll(false)
    setAmount(value)
  }

  const swapPlans = () => {
    if (!toGoalId) return
    setGoalId(toGoalId)
    setToGoalId(goalId)
  }

  const handleSubmit = () => {
    if (!canSubmit) return
    const params: GoalMoveParams =
      direction === 'transfer'
        ? { goalId: goal.id, toGoalId, amount: String(amountNum), direction, note, date }
        : { goalId: goal.id, accountId, amount, direction, note, date }
    if (editing) {
      const res = updateGoalMovement(editing.id, params)
      if (!res.ok) {
        const e = mutationError(res.reason, 'edit')
        notify.error(e.title, e.description)
        return
      }
      notify.success('Movimiento actualizado')
      onOpenChange(false)
      return
    }
    if (!moveToGoal(params)) {
      notify.error(
        direction === 'transfer'
          ? 'El monto supera lo ahorrado en el plan'
          : direction === 'in'
            ? 'El monto supera el Disponible de la cuenta'
            : 'El monto supera lo que puedes retirar hacia esta cuenta'
      )
      return
    }
    notify.success(
      direction === 'transfer'
        ? `Dinero movido a «${toGoal?.name}»`
        : direction === 'in'
          ? 'Aporte registrado'
          : 'Retiro registrado'
    )
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar movimiento del plan' : (goalProp ?? goal).name}</DialogTitle>
          <DialogDescription>
            {direction === 'transfer'
              ? `Mueve dinero entre tus planes de ahorro en ${getCurrency(goal.currency).label}, sin pasar por una cuenta.`
              : `Mueve dinero entre tus cuentas en ${getCurrency(goal.currency).label} y este plan de ahorro.`}
          </DialogDescription>
        </DialogHeader>

        {editing?.direction !== 'transfer' && (
          <div
            role="group"
            aria-label="Qué hacer con el dinero"
            className={cn('mb-4 grid gap-1 rounded-lg bg-muted/50 p-1', editing ? 'grid-cols-2' : 'grid-cols-3')}
          >
            {(editing ? (['in', 'out'] as const) : (['in', 'out', 'transfer'] as const)).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => (editing ? setDirection(o) : changeDirection(o))}
                aria-pressed={direction === o}
                className={cn(
                  'relative touch-target [--touch-inset-x:0px] rounded-md py-1.5 text-sm font-bold transition-all',
                  direction === o
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {SUBMIT_LABEL[o]}
              </button>
            ))}
          </div>
        )}

        {direction === 'transfer' && eligibleGoals.length < 2 ? (
          <p className="text-sm text-muted-foreground">
            Necesitas otro plan de ahorro activo en {getCurrency(goal.currency).label} (
            {getCurrency(goal.currency).symbol}) para mover dinero entre planes.
          </p>
        ) : direction !== 'transfer' && eligibleAccounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Necesitas al menos una cuenta en {getCurrency(goal.currency).label} (
            {getCurrency(goal.currency).symbol}) para mover dinero a este plan.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {direction === 'transfer' ? (
              <div className="flex flex-col gap-2">
                <Field label="Desde el plan">
                  <PlanSelect
                    label="Desde el plan"
                    goals={eligibleGoals}
                    savedIn={savedIn}
                    value={goalId}
                    onChange={(id) => (id === toGoalId ? swapPlans() : setGoalId(id))}
                  />
                </Field>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="self-center [--touch-inset-x:initial]"
                  onClick={swapPlans}
                  aria-label="Invertir los planes"
                >
                  <TransferIcon className="size-4 rotate-90" />
                </Button>
                <Field label="Hacia el plan">
                  <PlanSelect
                    label="Hacia el plan"
                    goals={eligibleGoals}
                    savedIn={savedIn}
                    value={toGoalId}
                    onChange={(id) => (id === goalId ? swapPlans() : setToGoalId(id))}
                  />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Solo puedes mover dinero entre planes de la misma moneda.
                </p>
              </div>
            ) : (
              <>
                {editing && (
                  <Field label="Plan de ahorro">
                    <PlanSelect
                      label="Plan de ahorro"
                      goals={eligibleGoals}
                      savedIn={savedIn}
                      value={goalId}
                      onChange={setGoalId}
                    />
                  </Field>
                )}
                <Field label={direction === 'in' ? 'Desde la cuenta' : 'Hacia la cuenta'}>
                  <AccountSelect
                    label={direction === 'in' ? 'Desde la cuenta' : 'Hacia la cuenta'}
                    accounts={eligibleAccounts}
                    availableByAccount={availableByAccount}
                    value={accountId}
                    onChange={setAccountId}
                  />
                </Field>
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <AmountField
                label="Monto"
                hint={getCurrency(goal.currency).symbol}
                value={shownAmount}
                onValueChange={changeAmount}
                autoFocus
              />
              <Field label="Fecha">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>

            {direction === 'transfer' && (
              <Button
                variant="outline"
                size="sm"
                className="-mt-1 h-auto min-h-7 max-w-full self-start whitespace-normal text-left wrap-anywhere"
                onClick={() => setMoveAll(true)}
                disabled={movable <= 0}
                aria-pressed={movingAll}
              >
                Mover todo ({formatMoney(movable, goal.currency)})
              </Button>
            )}

            {direction !== 'in' && loose > 0 && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                {formatMoney(loose, goal.currency)} de «{goal.name}» no tienen cuenta. Asígnales una
                desde la tarjeta del plan para poder {direction === 'out' ? 'retirarlos' : 'moverlos'}.
              </p>
            )}

            {editing && (
              <Field label="Nota">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opcional" />
              </Field>
            )}

            {direction === 'transfer' ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
                {transferParts && (
                  <div data-testid="plan-transfer-parts" className="flex flex-col gap-2">
                    <p className="text-xs font-bold text-muted-foreground">
                      De dónde sale
                    </p>
                    {transferParts.map((part) => {
                      const account = state.accounts.find((a) => a.id === part.accountId)
                      const Icon = getAccountIcon(account?.icon)
                      return (
                        <div key={part.accountId} className="flex flex-wrap items-center justify-between gap-x-3">
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon className="size-4 shrink-0 text-muted-foreground" />
                            <span className="truncate">{account?.name ?? 'Cuenta'}</span>
                          </span>
                          <span className="ml-auto min-w-0 text-right tabular-nums wrap-anywhere">
                            {formatMoney(part.amount, goal.currency)}
                          </span>
                        </div>
                      )
                    })}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-dashed border-border pt-2 font-black">
                      <span>Total a mover</span>
                      <span className="ml-auto min-w-0 text-right tabular-nums wrap-anywhere">{formatMoney(amountNum, goal.currency)}</span>
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-bold text-muted-foreground">
                    {transferParts ? 'Cómo quedan los planes' : 'Ahorrado hoy'}
                  </p>
                  {[
                    { plan: goal, sign: -1 },
                    { plan: toGoal, sign: 1 },
                  ].map(({ plan, sign }) => {
                    if (!plan) return null
                    const saved = savedIn(plan.id)
                    return (
                      <div key={plan.id} className="flex flex-wrap items-center justify-between gap-x-3">
                        <span className="min-w-0 truncate text-muted-foreground">{plan.name}</span>
                        <span className="ml-auto min-w-0 text-right tabular-nums wrap-anywhere">
                          {transferParts ? (
                            <>
                              <span className="text-muted-foreground">
                                {formatMoney(saved, plan.currency)} →{' '}
                              </span>
                              <span className="font-black">
                                {formatMoney(saved + sign * amountNum, plan.currency)}
                              </span>
                            </>
                          ) : (
                            <span className="font-black">{formatMoney(saved, plan.currency)}</span>
                          )}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {overPlan && (
                  <p className="text-xs text-destructive">El monto supera lo ahorrado en el plan.</p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <span className="text-muted-foreground">Ahorrado en el plan</span>
                  <span className="ml-auto min-w-0 text-right font-black tabular-nums wrap-anywhere">{formatMoney(goalBalance, goal.currency)}</span>
                </div>
                {target > 0 && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
                    <span className="text-muted-foreground">Restante para la meta</span>
                    {isGoalReached(goalBalance, target) ? (
                      <span className="flex items-center gap-1 font-black text-green-700 dark:text-green-400">
                        <CheckIcon className="size-3.5 shrink-0" />
                        Meta alcanzada
                      </span>
                    ) : (
                      <span data-testid="plan-remaining" className="ml-auto min-w-0 text-right font-black tabular-nums wrap-anywhere">
                        {formatMoney(target - goalBalance, goal.currency)}
                      </span>
                    )}
                  </div>
                )}
                {direction === 'out' && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
                    <span className="text-muted-foreground">Puedes retirar hacia esta cuenta</span>
                    <span data-testid="plan-withdrawable" className="ml-auto min-w-0 text-right font-black tabular-nums wrap-anywhere">
                      {formatMoney(withdrawable, goal.currency)}
                    </span>
                  </div>
                )}
                {overAccount && (
                  <p className="mt-1 text-xs text-destructive">
                    El monto supera el Disponible de la cuenta.
                  </p>
                )}
                {overGoal && (
                  <p className="mt-1 text-xs text-destructive">
                    Supera lo que puedes retirar hacia esta cuenta: lo que aportó otra cuenta solo
                    vuelve a esa cuenta.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit}>
            {editing ? 'Guardar cambios' : SUBMIT_LABEL[direction]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
