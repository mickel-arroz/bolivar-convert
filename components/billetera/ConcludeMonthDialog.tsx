'use client'

import { useEffect, useMemo, useState } from 'react'
import { Rates } from '@/constants/rates'
import { CurrencyId } from '@/constants/currencies'
import { WalletApi, formatMonthLabel } from '@/hooks/useWallet'
import { budgetableCategories, getAccountIcon, getCategoryIcon } from '@/constants/walletCategories'
import { DEFAULT_ACCOUNT_COLOR } from '@/constants/walletColors'
import { CloseIcon, RefreshIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { notify } from '@/lib/notify'
import { parseAmount, parseSigned } from '@/lib/wallet/compute'
import {
  isSettled,
  projectCarryovers,
  remainderGap,
  round2,
  splitMonthRemainder,
  type MonthCloseAllocation,
} from '@/lib/wallet/monthClose'
import {
  NONE,
  accountDebits,
  defaultPlan,
  destId,
  isCategoryDest,
  isDefaultPlan,
  isGoalDest,
  overdrawnAccounts,
  toDestination,
  tramoValues,
  type CloseRow,
  type RowPlan,
  type Tramo,
} from '@/lib/wallet/monthClosePlan'
import {
  clearMonthCloseDraft,
  loadMonthCloseDraft,
  saveMonthCloseDraft,
} from '@/lib/wallet/monthCloseDraft'
import { ConcludeMonthRow, type DestinationInfo, type NextMonth } from './ConcludeMonthRow'
import { formatMoney } from './format'

interface ConcludeMonthDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
  rates: Rates
  fromMonth: string | null
  toMonth: string
}

export function ConcludeMonthDialog({
  open,
  onOpenChange,
  wallet,
  rates,
  fromMonth,
  toMonth,
}: ConcludeMonthDialogProps) {
  const { state, accountFunds, budgetStatusForMonth, concludeBudgetMonth } = wallet
  const templateId = state.activeBudgetTemplateId
  const [plans, setPlans] = useState<Record<string, RowPlan>>({})
  const [openRow, setOpenRow] = useState<string | null>(null)
  // Última cuenta elegida por moneda: se propone en el siguiente tramo hacia un plan.
  const [lastAccount, setLastAccount] = useState<Partial<Record<CurrencyId, string>>>({})

  const rows = useMemo<CloseRow[]>(() => {
    if (!fromMonth) return []
    return budgetStatusForMonth(rates, fromMonth).map((r) => ({
      categoryId: r.budget.categoryId,
      name: r.categoryName,
      icon: r.categoryIcon,
      color: r.categoryColor,
      currency: r.budget.currency,
      limit: r.limit,
      remaining: r.effectiveLimit - r.actual,
    }))
  }, [fromMonth, rates, budgetStatusForMonth])

  // Moneda del presupuesto de cada categoría en la plantilla activa (el del mes nuevo
  // manda); una categoría sin presupuesto acepta cualquier moneda, porque se crea.
  const budgetCurrency = useMemo(() => {
    const byCategory = new Map<string, CurrencyId>()
    for (const b of state.budgets) {
      if (b.templateId !== state.activeBudgetTemplateId) continue
      if (b.month === toMonth || (b.month === fromMonth && !byCategory.has(b.categoryId))) {
        byCategory.set(b.categoryId, b.currency)
      }
    }
    return byCategory
  }, [state.budgets, state.activeBudgetTemplateId, fromMonth, toMonth])

  // Arrastre neto (extra − Déficit arrastrado) y estimado que cada categoría ya tiene en
  // el mes nuevo, antes del Reparto del cierre.
  const { baseCarryover, nextLimit } = useMemo(() => {
    const carry = new Map<string, number>()
    const limits = new Map<string, number>()
    for (const b of state.budgets) {
      if (b.templateId !== state.activeBudgetTemplateId || b.month !== toMonth) continue
      carry.set(b.categoryId, parseSigned(b.carryover) - parseAmount(b.carriedDeficit))
      limits.set(b.categoryId, parseAmount(b.limit))
    }
    return { baseCarryover: carry, nextLimit: limits }
  }, [state.budgets, state.activeBudgetTemplateId, toMonth])

  const categories = useMemo(() => budgetableCategories(state.categories), [state.categories])
  const availableByAccount = useMemo(
    () => new Map(accountFunds.map((f) => [f.accountId, f.available])),
    [accountFunds]
  )

  // Al abrir se retoma el reparto que quedó a medias; lo no editado usa el de defecto (`planOf`).
  useEffect(() => {
    if (!open) return
    /* eslint-disable react-hooks/set-state-in-effect */
    setPlans(fromMonth ? loadMonthCloseDraft(fromMonth, templateId) : {})
    setOpenRow(null)
    setLastAccount({})
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, fromMonth, templateId])

  if (!fromMonth) return null

  const toLabel = formatMonthLabel(toMonth)
  const pending = rows.filter((r) => !isSettled(r.remaining))
  const settled = rows.filter((r) => isSettled(r.remaining))
  const accountsIn = (currency: CurrencyId) => state.accounts.filter((a) => a.currency === currency)

  // Un reparto guardado puede apuntar a algo que ya cambió o se eliminó.
  const isDestValid = (r: CloseRow, dest: string) => {
    if (dest === NONE) return true
    if (isCategoryDest(dest)) {
      const id = destId(dest)
      if (id === r.categoryId) return true
      return categories.some((c) => c.id === id) && (budgetCurrency.get(id) ?? r.currency) === r.currency
    }
    return (
      r.remaining > 0 &&
      state.goals.some((g) => g.id === destId(dest) && !g.completedAt && g.currency === r.currency)
    )
  }
  const planOf = (r: CloseRow): RowPlan => {
    const plan = plans[r.categoryId]
    if (!plan || !plan.tramos.every((t) => isDestValid(r, t.dest))) return defaultPlan(r.categoryId)
    const accounts = accountsIn(r.currency)
    return {
      ...plan,
      tramos: plan.tramos.map((t) =>
        t.accountId && !accounts.some((a) => a.id === t.accountId) ? { ...t, accountId: undefined } : t
      ),
    }
  }
  const accountName = (id: string) => state.accounts.find((a) => a.id === id)?.name ?? 'Cuenta'

  const updatePlan = (r: CloseRow, plan: RowPlan) => {
    const next = { ...plans, [r.categoryId]: plan }
    setPlans(next)
    saveMonthCloseDraft(fromMonth, templateId, next)
    const previous = planOf(r).tramos
    const chosen = plan.tramos.find((t, j) => t.accountId && t.accountId !== previous[j]?.accountId)
    if (chosen?.accountId) setLastAccount((l) => ({ ...l, [r.currency]: chosen.accountId }))
  }

  // Una categoría sin presupuesto se crea en la moneda de quien le manda dinero, así que
  // no puede recibir tramos de dos monedas distintas.
  const newCategoryCurrencies = new Map<string, Set<CurrencyId>>()
  for (const r of rows) {
    for (const t of planOf(r).tramos) {
      if (!isCategoryDest(t.dest) || budgetCurrency.has(destId(t.dest))) continue
      newCategoryCurrencies.set(t.dest, (newCategoryCurrencies.get(t.dest) ?? new Set()).add(r.currency))
    }
  }
  const mixesCurrencies = (plan: RowPlan) =>
    plan.tramos.some((t) => (newCategoryCurrencies.get(t.dest)?.size ?? 0) > 1)

  const splits = pending.map((r) => splitMonthRemainder(r.remaining, planOf(r).mode, tramoValues(planOf(r))))
  const debits = accountDebits(pending.map(planOf), splits)
  const overdrawn = overdrawnAccounts(debits, availableByAccount)

  const problemOf = (r: CloseRow, split: number[] | null): string | null => {
    const plan = planOf(r)
    if (mixesCurrencies(plan)) return 'Una categoría nueva no puede recibir dinero de dos monedas.'
    if (!split) {
      const values = tramoValues(plan)
      if (values.some((v) => v <= 0)) return 'Escribe una cantidad en cada destino.'
      const gap = remainderGap(r.remaining, plan.mode, values)
      if (Math.abs(gap) < 0.005) return 'El último destino se queda sin monto: ajusta las cantidades.'
      const amount = Math.abs(plan.mode === 'percent' ? (r.remaining * gap) / 100 : gap)
      return gap > 0 ? `Faltan ${formatMoney(amount, r.currency)}` : `Te pasaste por ${formatMoney(amount, r.currency)}`
    }
    const toGoals = plan.tramos.filter((t) => isGoalDest(t.dest))
    if (toGoals.some((t) => !t.accountId)) return 'Elige de qué cuenta sale el dinero del plan.'
    const short = toGoals.find((t) => overdrawn.has(t.accountId!))?.accountId
    if (!short) return null
    return `«${accountName(short)}» tiene ${formatMoney(availableByAccount.get(short) ?? 0, r.currency)} disponibles y este cierre le saca ${formatMoney(debits.get(short) ?? 0, r.currency)}. Baja el monto o usa otra cuenta.`
  }
  const problems = pending.map((r, i) => problemOf(r, splits[i]))
  const problemCount = problems.filter(Boolean).length

  const allocations: MonthCloseAllocation[] = pending.flatMap((r, i) =>
    planOf(r).tramos.flatMap((t, j) => {
      const amount = splits[i]?.[j]
      return amount ? [{ fromCategoryId: r.categoryId, destination: toDestination(t), amount }] : []
    })
  )
  const projections = projectCarryovers(baseCarryover, allocations)
  const projectedOf = (categoryId: string) =>
    projections.get(categoryId)?.total ?? baseCarryover.get(categoryId) ?? 0
  // Si la categoría aún no tiene presupuesto en el mes nuevo, arranca con el estimado
  // del mes que se concluye (el que se copia al concluir).
  const estimateOf = (categoryId: string) =>
    nextLimit.get(categoryId) ?? rows.find((r) => r.categoryId === categoryId)?.limit ?? 0
  const nameOf = (categoryId: string) =>
    categories.find((c) => c.id === categoryId)?.name ?? rows.find((r) => r.categoryId === categoryId)?.name ?? '—'

  const nextMonthOf = (r: CloseRow): NextMonth => {
    const projection = projections.get(r.categoryId)
    const incoming = new Map<string, number>()
    let own = projection?.base ?? baseCarryover.get(r.categoryId) ?? 0
    for (const f of projection?.flows ?? []) {
      if (f.fromCategoryId === r.categoryId) own += f.amount
      else incoming.set(f.fromCategoryId, (incoming.get(f.fromCategoryId) ?? 0) + f.amount)
    }
    return {
      label: toLabel,
      estimate: estimateOf(r.categoryId),
      own: round2(own),
      incoming: [...incoming].map(([categoryId, amount]) => ({ categoryId, name: nameOf(categoryId), amount })),
      carry: projectedOf(r.categoryId),
    }
  }

  // Lo que un tramo hacia otra categoría le hace a su deuda, con todos los demás tramos
  // que también le llegan ya contados.
  const debtChangeFrom = (r: CloseRow) => (t: Tramo, amount: number) => {
    if (!isCategoryDest(t.dest) || destId(t.dest) === r.categoryId) return null
    const after = projectedOf(destId(t.dest))
    const before = round2(after - amount)
    if (before > -0.005 && after > -0.005) return null
    const estimate = estimateOf(destId(t.dest))
    return { before: round2(estimate + before), after: round2(estimate + after) }
  }

  const infoFor = (r: CloseRow) => (dest: string): DestinationInfo => {
    if (dest === NONE) return { label: 'Descartar', Icon: CloseIcon }
    if (dest === `cat:${r.categoryId}`) {
      return { label: r.remaining < 0 ? `Descontar de ${toLabel}` : `Pasar a ${toLabel}`, Icon: RefreshIcon }
    }
    if (isCategoryDest(dest)) {
      const c = categories.find((x) => x.id === destId(dest))
      return { label: c?.name ?? '—', Icon: getCategoryIcon(c?.icon ?? 'other'), color: c?.color }
    }
    const g = state.goals.find((x) => x.id === destId(dest))
    return { label: g?.name ?? '—', Icon: getAccountIcon(g?.icon), color: g?.color ?? DEFAULT_ACCOUNT_COLOR }
  }

  const categoryOptionsFor = (r: CloseRow) =>
    categories
      .filter((c) => {
        if (c.id === r.categoryId) return false
        const fixed = budgetCurrency.get(c.id)
        if (fixed) return fixed === r.currency
        const claimed = newCategoryCurrencies.get(`cat:${c.id}`)
        return !claimed || [...claimed].every((x) => x === r.currency)
      })
      .map((c) => {
        const owed = projectedOf(c.id)
        return {
          dest: `cat:${c.id}`,
          note: owed <= -0.005 ? `Debe ${formatMoney(-owed, r.currency)}` : undefined,
        }
      })
  const goalOptionsFor = (r: CloseRow) =>
    r.remaining < 0 || accountsIn(r.currency).length === 0
      ? []
      : state.goals
          .filter((g) => !g.completedAt && g.currency === r.currency)
          .map((g) => ({ dest: `goal:${g.id}` }))

  const totals = new Map<CurrencyId, { surplus: number; deficit: number }>()
  for (const r of pending) {
    const t = totals.get(r.currency) ?? { surplus: 0, deficit: 0 }
    if (r.remaining > 0) t.surplus += r.remaining
    else t.deficit -= r.remaining
    totals.set(r.currency, t)
  }
  const listTotals = (key: 'surplus' | 'deficit') =>
    [...totals]
      .filter(([, t]) => t[key] >= 0.005)
      .map(([currency, t]) => formatMoney(t[key], currency))
      .join(' y ')
  const surplusText = listTotals('surplus')
  const deficitText = listTotals('deficit')

  const modified = pending.some((r) => !isDefaultPlan(planOf(r), r.categoryId))
  const handleReset = () => {
    setPlans({})
    setOpenRow(null)
    clearMonthCloseDraft()
  }

  const reviewFirstProblem = () => {
    const first = pending[problems.findIndex(Boolean)]
    if (!first) return
    setOpenRow(first.categoryId)
    requestAnimationFrame(() =>
      document.getElementById(`cierre-${first.categoryId}`)?.scrollIntoView({ block: 'start' })
    )
  }

  const handleConfirm = () => {
    if (problemCount > 0) return
    if (!concludeBudgetMonth(fromMonth, toMonth, allocations)) {
      notify.error('No se pudo concluir el mes', 'Revisa el Disponible de las cuentas y vuelve a intentarlo.')
      return
    }
    clearMonthCloseDraft()
    notify.success(`${formatMonthLabel(fromMonth)} concluido`)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl">
        <div className="flex flex-1 flex-col">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl">Concluir {formatMonthLabel(fromMonth)}</DialogTitle>
            <DialogDescription className="text-base">
              {surplusText && `Te sobraron ${surplusText}. `}
              {deficitText && `Debes ${deficitText}. `}
              {pending.length > 0
                ? `Si no cambias nada, todo pasa a ${toLabel}.`
                : `Los estimados pasan a ${toLabel}.`}
            </DialogDescription>
          </DialogHeader>

          {pending.length > 0 && (
            <ul className="divide-y divide-border border-y border-border">
              {pending.map((r, i) => (
                <ConcludeMonthRow
                  key={r.categoryId}
                  row={r}
                  plan={planOf(r)}
                  split={splits[i]}
                  problem={problems[i]}
                  open={openRow === r.categoryId}
                  onOpen={() => setOpenRow(r.categoryId)}
                  onClose={() => setOpenRow(null)}
                  onChange={(plan) => updatePlan(r, plan)}
                  infoOf={infoFor(r)}
                  categoryOptions={categoryOptionsFor(r)}
                  goalOptions={goalOptionsFor(r)}
                  accounts={accountsIn(r.currency)}
                  availableByAccount={availableByAccount}
                  suggestedAccountId={
                    accountsIn(r.currency).length === 1
                      ? accountsIn(r.currency)[0].id
                      : lastAccount[r.currency]
                  }
                  debtChange={debtChangeFrom(r)}
                  next={nextMonthOf(r)}
                  canBeCovered={
                    r.remaining < 0 &&
                    nextMonthOf(r).incoming.length === 0 &&
                    pending.some((o) => o.currency === r.currency && o.remaining > 0)
                  }
                />
              ))}
            </ul>
          )}

          {settled.length > 0 && (
            <div className="py-4 text-sm">
              <p className="text-muted-foreground">Quedaron justas, sin sobrante ni deuda</p>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                {settled.map((r) => {
                  const Icon = getCategoryIcon(r.icon)
                  return (
                    <li key={r.categoryId} className="flex min-w-0 items-center gap-2 font-semibold">
                      <Icon className="size-4 shrink-0" style={r.color ? { color: r.color } : undefined} />
                      <span className="truncate">{r.name}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {rows.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No hay presupuestos en {formatMonthLabel(fromMonth)}.
            </p>
          )}
        </div>

        <DialogFooter className="border-t border-border">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
            {modified && (
              <Button variant="ghost" className="self-start sm:self-center" onClick={handleReset}>
                <RefreshIcon className="size-4" /> Restablecer
              </Button>
            )}
            {debits.size > 0 && (
              <ul data-testid="close-debits" className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                {[...debits].map(([id, amount]) => {
                  const currency = state.accounts.find((a) => a.id === id)?.currency ?? 'VES'
                  const left = (availableByAccount.get(id) ?? 0) - amount
                  return (
                    <li key={id} className={overdrawn.has(id) ? 'text-destructive' : 'text-muted-foreground'}>
                      <span className="font-semibold text-foreground">{accountName(id)}</span> aparta{' '}
                      <span className="tabular-nums">{formatMoney(amount, currency)}</span>
                      {overdrawn.has(id) ? ', más de lo que tiene disponible' : (
                        <>
                          {' '}y le quedan <span className="tabular-nums">{formatMoney(left, currency)}</span>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:ml-auto sm:flex">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              {problemCount > 0 ? (
                <Button onClick={reviewFirstProblem}>
                  Revisar {problemCount} {problemCount === 1 ? 'categoría' : 'categorías'}
                </Button>
              ) : (
                <Button onClick={handleConfirm}>Concluir mes</Button>
              )}
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
