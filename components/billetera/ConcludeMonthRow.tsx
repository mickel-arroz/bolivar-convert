'use client'

import { ReactNode, createElement } from 'react'
import type { Account } from '@/hooks/useWallet'
import { CurrencyId, getCurrency } from '@/constants/currencies'
import { getCategoryIcon } from '@/constants/walletCategories'
import { AlertIcon, CheckIcon, PlusIcon, TrashIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { remainderGap, round2, type CloseMode } from '@/lib/wallet/monthClose'
import {
  NONE,
  destId,
  isCategoryDest,
  isGoalDest,
  tramoValues,
  type CloseRow,
  type RowPlan,
  type Tramo,
} from '@/lib/wallet/monthClosePlan'
import { AccountSelect } from './AccountSelect'
import { DecimalInput } from './fields'
import { formatMoney } from './format'

export interface DestinationInfo {
  label: string
  Icon: ReturnType<typeof getCategoryIcon>
  color?: string
}

/** Cómo arranca la categoría en el mes nuevo con lo que se decidió. */
export interface NextMonth {
  label: string
  estimate: number
  /** Arrastre propio: lo que ya tenía más lo que se deja a sí misma. */
  own: number
  incoming: { categoryId: string; name: string; amount: number }[]
  carry: number
}

export interface DestinationOption {
  dest: string
  note?: string
}

const signedColor = (n: number) =>
  n >= 0.005 ? 'text-green-700 dark:text-green-400' : n <= -0.005 ? 'text-destructive' : 'text-foreground'

const formatSigned = (n: number, currency: CurrencyId) => formatMoney(n, currency, { signed: true })

function DestinationLabel({ info, note }: { info: DestinationInfo; note?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <info.Icon className="size-4 shrink-0" style={info.color ? { color: info.color } : undefined} />
      <span className="truncate">{info.label}</span>
      {note}
    </span>
  )
}

interface ConcludeMonthRowProps {
  row: CloseRow
  plan: RowPlan
  /** Monto de cada tramo, o `null` si el reparto no cuadra. */
  split: number[] | null
  problem: string | null
  open: boolean
  onOpen: () => void
  onClose: () => void
  onChange: (plan: RowPlan) => void
  infoOf: (dest: string) => DestinationInfo
  categoryOptions: DestinationOption[]
  goalOptions: DestinationOption[]
  accounts: Account[]
  availableByAccount: ReadonlyMap<string, number>
  /** Cuenta que se propone al elegir un plan. */
  suggestedAccountId: string | undefined
  /** Cómo cambia lo que tendrá la categoría de un tramo, si estaba o queda en deuda. */
  debtChange: (tramo: Tramo, amount: number) => { before: number; after: number } | null
  next: NextMonth
  canBeCovered: boolean
}

export function ConcludeMonthRow(props: ConcludeMonthRowProps) {
  const { row, plan, split, problem, open, onOpen, onClose, infoOf } = props
  const short = row.remaining < 0
  const describe = (dest: string): DestinationInfo => {
    const info = infoOf(dest)
    if (isGoalDest(dest)) return { ...info, label: `Guardar en ${info.label}` }
    if (!isCategoryDest(dest) || destId(dest) === row.categoryId) return info
    return { ...info, label: `${short ? 'Descontar de' : 'Pasar a'} ${info.label}` }
  }
  return (
    <li id={`cierre-${row.categoryId}`} className="scroll-mt-20 py-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-bold">
            {createElement(getCategoryIcon(row.icon), {
              className: 'size-4 shrink-0',
              style: row.color ? { color: row.color } : undefined,
            })}
            <span className="truncate">{row.name}</span>
          </p>
          <p className={cn('text-sm font-semibold tabular-nums wrap-anywhere', signedColor(row.remaining))}>
            {short ? 'Debes' : 'Te sobraron'} {formatMoney(Math.abs(row.remaining), row.currency)}
          </p>
        </div>

        <ul className="col-span-2 row-start-2 flex min-w-0 flex-col gap-1 text-sm sm:col-span-1 sm:col-start-2 sm:row-start-1">
          {!open &&
            plan.tramos.map((t, j) => (
              <li key={j} className="flex flex-wrap items-center justify-between gap-x-3">
                <DestinationLabel info={describe(t.dest)} />
                {plan.tramos.length > 1 && split && (
                  <span className="ml-auto min-w-0 text-right tabular-nums text-muted-foreground wrap-anywhere">
                    {formatMoney(Math.abs(split[j]), row.currency)}
                  </span>
                )}
              </li>
            ))}
        </ul>

        <Button
          variant={open ? 'secondary' : 'outline'}
          className="col-start-2 row-start-1 sm:col-start-3"
          onClick={open ? onClose : onOpen}
          aria-expanded={open}
          aria-label={open ? undefined : `Cambiar reparto de ${row.name}`}
        >
          {!open &&
            (problem ? (
              <AlertIcon className="size-4 text-destructive" />
            ) : (
              <CheckIcon className="size-4 text-green-700 dark:text-green-400" />
            ))}
          {open ? 'Listo' : 'Cambiar'}
        </Button>
      </div>

      {problem && split && !open && (
        <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-destructive">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          {problem}
        </p>
      )}

      {open && <RowEditor {...props} />}
    </li>
  )
}

function RowEditor({
  row,
  plan,
  split,
  problem,
  onChange,
  infoOf,
  categoryOptions,
  goalOptions,
  accounts,
  availableByAccount,
  suggestedAccountId,
  debtChange,
  next,
  canBeCovered,
}: ConcludeMonthRowProps) {
  const values = tramoValues(plan)
  const total = Math.abs(row.remaining)
  const gap = remainderGap(row.remaining, plan.mode, values)

  // Al cambiar de modo el último tramo se queda con lo que falte, para que un
  // reparto que cuadraba siga cuadrando pese al redondeo.
  const setMode = (mode: CloseMode) => {
    if (mode === plan.mode) return
    const converted = values.map((v) =>
      round2(mode === 'amount' ? (total * v) / 100 : total > 0 ? (v / total) * 100 : 0)
    )
    if (split) {
      const others = converted.slice(0, -1).reduce((a, b) => a + b, 0)
      converted[converted.length - 1] = round2((mode === 'amount' ? total : 100) - others)
    }
    onChange({ mode, tramos: plan.tramos.map((t, j) => ({ ...t, value: String(converted[j]) })) })
  }
  const setTramo = (j: number, patch: Partial<Tramo>) =>
    onChange({ ...plan, tramos: plan.tramos.map((t, k) => (k === j ? { ...t, ...patch } : t)) })
  const setDest = (j: number, dest: string) =>
    setTramo(j, {
      dest,
      accountId: isGoalDest(dest) ? (plan.tramos[j].accountId ?? suggestedAccountId) : undefined,
    })
  const addTramo = () =>
    onChange({
      ...plan,
      tramos: [...plan.tramos, { dest: NONE, value: gap >= 0.005 ? String(round2(gap)) : '' }],
    })
  const removeTramo = (j: number) =>
    onChange({ ...plan, tramos: plan.tramos.filter((_, k) => k !== j) })

  const suffix = plan.mode === 'percent' ? '%' : getCurrency(row.currency).symbol
  const option = ({ dest, note }: DestinationOption) => (
    <SelectItem key={dest} value={dest}>
      <DestinationLabel
        info={infoOf(dest)}
        note={note && <span className="shrink-0 text-xs font-semibold text-destructive">{note}</span>}
      />
    </SelectItem>
  )

  return (
    <div className="mt-4 grid gap-6 rounded-xl bg-muted/40 p-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-sm font-semibold">
            {row.remaining < 0 ? '¿De dónde se descuenta?' : '¿A dónde va lo que sobró?'}
          </p>
          <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-background p-1">
            {(
              [
                { id: 'percent', label: '%', name: 'Porcentaje' },
                { id: 'amount', label: getCurrency(row.currency).symbol, name: 'Monto' },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setMode(o.id)}
                aria-label={o.name}
                aria-pressed={plan.mode === o.id}
                className={cn(
                  'relative touch-target [--touch-inset-x:0px] min-w-11 rounded-md px-3 py-1.5 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50',
                  plan.mode === o.id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {canBeCovered && (
          <p className="text-sm text-muted-foreground">
            Puedes cubrir esta deuda enviándole lo que sobró en otra categoría.
          </p>
        )}

        <ul className="flex flex-col gap-4">
          {plan.tramos.map((t, j) => {
            const amount = split?.[j]
            const debt = amount ? debtChange(t, amount) : null
            return (
              <li key={j} className="flex flex-col gap-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <Select value={t.dest} onValueChange={(v) => setDest(j, v as string)}>
                      <SelectTrigger className="bg-card" aria-label={`A dónde va la parte ${j + 1} de ${row.name}`}>
                        <SelectValue>{(val) => <DestinationLabel info={infoOf(String(val))} />}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {option({ dest: `cat:${row.categoryId}` })}
                        {goalOptions.length > 0 && (
                          <SelectGroup>
                            <SelectLabel>Guardar en un plan de ahorro</SelectLabel>
                            {goalOptions.map(option)}
                          </SelectGroup>
                        )}
                        {categoryOptions.length > 0 && (
                          <SelectGroup>
                            <SelectLabel>Pasar a otra categoría</SelectLabel>
                            {categoryOptions.map(option)}
                          </SelectGroup>
                        )}
                        <SelectGroup>
                          <SelectLabel>Otro</SelectLabel>
                          {option({ dest: NONE })}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="relative">
                    <DecimalInput
                      aria-label={`Destino ${j + 1} de ${row.name}`}
                      value={t.value}
                      onValueChange={(value) => setTramo(j, { value })}
                      className="h-10 bg-card pr-10 text-right tabular-nums"
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                      {suffix}
                    </span>
                  </div>
                  {plan.tramos.length > 1 ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10 max-md:size-11 text-muted-foreground hover:text-destructive"
                      onClick={() => removeTramo(j)}
                      aria-label={`Quitar destino ${j + 1} de ${row.name}`}
                    >
                      <TrashIcon className="size-4" />
                    </Button>
                  ) : (
                    <span className="hidden size-10 sm:block" />
                  )}
                </div>

                {isGoalDest(t.dest) && (
                  <div className="grid grid-cols-1 items-center gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
                    <span className="text-sm text-muted-foreground">Sale de la cuenta</span>
                    <AccountSelect
                      className="bg-card"
                      label={`Cuenta de la parte ${j + 1} de ${row.name}`}
                      accounts={accounts}
                      availableByAccount={availableByAccount}
                      value={t.accountId ?? ''}
                      onChange={(accountId) => setTramo(j, { accountId })}
                    />
                  </div>
                )}
                {plan.mode === 'percent' && !!amount && (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    Son {formatMoney(Math.abs(amount), row.currency)}
                  </p>
                )}
                {debt && isCategoryDest(t.dest) && (
                  <p className="text-sm text-muted-foreground">
                    {infoOf(t.dest).label} pasa de{' '}
                    <span className={cn('font-semibold tabular-nums', signedColor(debt.before))}>
                      {formatMoney(debt.before, row.currency)}
                    </span>{' '}
                    a{' '}
                    <span className={cn('font-semibold tabular-nums', signedColor(debt.after))}>
                      {formatMoney(debt.after, row.currency)}
                    </span>{' '}
                    disponibles.
                  </p>
                )}
              </li>
            )
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            className="shrink-0"
            onClick={addTramo}
            aria-label={`Agregar destino a ${row.name}`}
          >
            <PlusIcon className="size-4" /> Agregar destino
          </Button>
          <p
            role="status"
            className={cn(
              'flex min-w-0 items-center gap-1.5 text-sm font-semibold',
              problem ? 'text-destructive' : 'text-green-700 dark:text-green-400'
            )}
          >
            {problem ? <AlertIcon className="size-4 shrink-0" /> : <CheckIcon className="size-4 shrink-0" />}
            {problem ?? 'Todo repartido'}
          </p>
        </div>
      </div>

      <NextMonthSummary next={next} currency={row.currency} />
    </div>
  )
}

function NextMonthSummary({ next, currency }: { next: NextMonth; currency: CurrencyId }) {
  const line = (key: string, label: string, amount: number, signed = true) => (
    <div key={key} className="flex items-baseline justify-between gap-3">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd className={cn('shrink-0 font-semibold', signed && signedColor(amount))}>
        {signed ? formatSigned(amount, currency) : formatMoney(amount, currency)}
      </dd>
    </div>
  )
  const available = round2(next.estimate + next.carry)
  return (
    <div className="flex flex-col gap-2 text-sm tabular-nums">
      <p className="font-semibold">Así empieza en {next.label}</p>
      <dl className="flex flex-col gap-1.5">
        {line('estimate', 'Estimado', next.estimate, false)}
        {Math.abs(next.own) >= 0.005 && line('own', next.own < 0 ? 'Deuda propia' : 'Sobrante propio', next.own)}
        {next.incoming.map((i) => line(i.categoryId, `De ${i.name}`, i.amount))}
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-1.5 font-bold">
          <dt>Disponible</dt>
          <dd className={available < 0 ? 'text-destructive' : undefined}>{formatMoney(available, currency)}</dd>
        </div>
      </dl>
    </div>
  )
}
