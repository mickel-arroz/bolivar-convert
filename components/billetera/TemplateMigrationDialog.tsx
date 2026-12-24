'use client'

import { useEffect, useMemo, useState } from 'react'
import { Rates } from '@/constants/rates'
import { CurrencyId } from '@/constants/currencies'
import { WalletApi, BudgetTransferInput, formatMonthLabel } from '@/hooks/useWallet'
import { getCategoryIcon } from '@/constants/walletCategories'
import { parseAmount, normalize } from '@/lib/wallet/compute'
import { planTemplateSwitch } from '@/lib/wallet/templateSwitch'
import { PlusIcon, TrashIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction
} from '@/components/ui/alert-dialog'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { DecimalInput } from './fields'
import { formatMoney } from './format'

interface TemplateMigrationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
  rates: Rates
  /** Plantilla que se va a activar (destinos). Los orígenes son la plantilla activa. */
  toTemplateId: string
  month: string
}

type AllocMode = 'percent' | 'fixed'
interface Alloc {
  id: string
  destCategoryId: string
  mode: AllocMode
  value: string
}

const EPS = 0.005
let allocSeq = 0
const nextAllocId = () => `a${allocSeq++}`

export function TemplateMigrationDialog({
  open,
  onOpenChange,
  wallet,
  rates,
  toTemplateId,
  month
}: TemplateMigrationDialogProps) {
  const { state, applyBudgetTemplate } = wallet
  const [allocs, setAllocs] = useState<Record<string, Alloc[]>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)

  const categoryById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  )

  const toName =
    state.budgetTemplates.find((t) => t.id === toTemplateId)?.name ?? 'la nueva plantilla'
  const fromName =
    state.budgetTemplates.find((t) => t.id === state.activeBudgetTemplateId)?.name ??
    'la plantilla anterior'

  const plan = useMemo(
    () => (open ? planTemplateSwitch(state, toTemplateId, month, rates) : null),
    [open, state, toTemplateId, month, rates]
  )

  // Un gasto resta, así que se muestra y reparte en negativo.
  const sources = useMemo(
    () =>
      (plan?.sources ?? []).map((x) => {
        const category = categoryById.get(x.categoryId)
        return {
          key: `${x.kind}:${x.categoryId}`,
          kind: x.kind,
          categoryId: x.categoryId,
          name: category?.name ?? 'Desconocida',
          icon: category?.icon ?? 'other',
          color: category?.color,
          currency: x.currency,
          transferable: x.kind === 'spent' ? -x.amount : x.amount
        }
      }),
    [plan, categoryById]
  )

  const destinations = useMemo(
    () =>
      (plan?.destinations ?? []).map((d) => ({
        ...d,
        name: categoryById.get(d.categoryId)?.name ?? '—'
      })),
    [plan, categoryById]
  )

  // Al abrir, cada extra va entero a la misma categoría si existe en la plantilla nueva.
  useEffect(() => {
    if (!open) return
    const initial: Record<string, Alloc[]> = {}
    for (const s of sources) {
      if (s.kind !== 'extra' || !destinations.some((d) => d.categoryId === s.categoryId)) continue
      initial[s.key] = [
        { id: nextAllocId(), destCategoryId: s.categoryId, mode: 'percent', value: '100' }
      ]
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAllocs(initial)
    // Solo al abrir: recalcular con cada cambio borraría lo que el usuario repartió.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const allocAmount = (transferable: number, a: Alloc): number => {
    const v = parseAmount(a.value)
    if (v <= 0) return 0
    return a.mode === 'percent'
      ? (transferable * v) / 100
      : Math.sign(transferable) * v
  }

  const allocFraction = (transferable: number, a: Alloc): number => {
    const v = parseAmount(a.value)
    if (v <= 0) return 0
    return a.mode === 'percent' ? v / 100 : v / Math.abs(transferable)
  }

  const sumFor = (sourceKey: string, transferable: number) =>
    (allocs[sourceKey] ?? []).reduce(
      (acc, a) => acc + allocAmount(transferable, a),
      0
    )

  const isOver = (transferable: number, sum: number) =>
    Math.abs(sum) > Math.abs(transferable) + EPS
  const anyOver = sources.some((s) =>
    isOver(s.transferable, sumFor(s.key, s.transferable))
  )

  const pendingSources = sources.filter(
    (s) => Math.abs(s.transferable - sumFor(s.key, s.transferable)) > EPS
  )

  const setSourceAllocs = (
    categoryId: string,
    updater: (prev: Alloc[]) => Alloc[]
  ) =>
    setAllocs((prev) => ({
      ...prev,
      [categoryId]: updater(prev[categoryId] ?? [])
    }))

  const addAlloc = (categoryId: string) =>
    setSourceAllocs(categoryId, (prev) => [
      ...prev,
      {
        id: nextAllocId(),
        destCategoryId: destinations[0]?.categoryId ?? '',
        mode: 'percent',
        value: ''
      }
    ])

  const updateAlloc = (categoryId: string, id: string, patch: Partial<Alloc>) =>
    setSourceAllocs(categoryId, (prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
    )

  const removeAlloc = (categoryId: string, id: string) =>
    setSourceAllocs(categoryId, (prev) => prev.filter((a) => a.id !== id))

  const toDestination = (amount: number, from: CurrencyId, to: CurrencyId) =>
    normalize(amount, from, to, rates, state.statsRateSource)

  // Sin tasa la conversión da 0 y el monto se perdería en silencio.
  const ratesMissing =
    !!plan?.ratesMissing ||
    sources.some((s) =>
      (allocs[s.key] ?? []).some((a) => {
        const dest = destinations.find((d) => d.categoryId === a.destCategoryId)
        return (
          !!dest &&
          allocFraction(s.transferable, a) > 0 &&
          toDestination(1, s.currency, dest.currency) <= 0
        )
      })
    )

  const handleApplyClick = () => {
    if (pendingSources.length > 0) {
      setConfirmOpen(true)
      return
    }
    handleApply()
  }

  const handleApply = () => {
    setConfirmOpen(false)
    const transfers: BudgetTransferInput[] = []
    for (const source of sources) {
      for (const a of allocs[source.key] ?? []) {
        if (!a.destCategoryId) continue
        const f = allocFraction(source.transferable, a)
        if (f <= 0) continue
        const dest = destinations.find((d) => d.categoryId === a.destCategoryId)
        if (!dest) continue
        const amount = source.transferable * f
        const converted = toDestination(amount, source.currency, dest.currency)
        transfers.push({
          fromCategoryId: source.categoryId,
          toCategoryId: dest.categoryId,
          extra: source.kind === 'extra' ? converted : 0,
          spent: source.kind === 'spent' ? -converted : 0,
          currency: dest.currency,
          sourceExtra: source.kind === 'extra' ? amount : 0
        })
      }
    }
    applyBudgetTemplate(toTemplateId, month, transfers)
    onOpenChange(false)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Activar «{toName}»
            </DialogTitle>
            <DialogDescription>
              Tus gastos de {formatMonthLabel(month)} ya cuentan solos en las categorías que
              también están en «{toName}». Decide solo qué hacer con lo de abajo.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            {sources.length === 0 && (
              <p className="rounded-lg border border-dashed border-border/60 px-3 py-3 text-center text-sm text-muted-foreground">
                No hay saldos que migrar. Se activará la plantilla directamente.
              </p>
            )}

            {sources.map((source) => {
              const Icon = getCategoryIcon(source.icon)
              const list = allocs[source.key] ?? []
              const sum = sumFor(source.key, source.transferable)
              const over = isOver(source.transferable, sum)
              const unassigned = source.transferable - sum
              const negative = source.transferable < 0
              return (
                <div
                  key={source.key}
                  className="flex flex-col gap-2 rounded-lg border border-border/50 bg-muted/20 px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-bold">
                      <Icon
                        className="size-4 shrink-0"
                        style={
                          source.color ? { color: source.color } : undefined
                        }
                      />
                      <span className="truncate">{source.name}</span>
                    </span>
                    <span
                      className={cn(
                        'ml-auto min-w-0 text-right text-xs font-bold tabular-nums wrap-anywhere',
                        negative
                          ? 'text-destructive'
                          : 'text-green-700 dark:text-green-400'
                      )}
                    >
                      {source.transferable > 0 ? '+' : ''}
                      {formatMoney(source.transferable, source.currency)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {source.kind === 'spent'
                      ? `Ya gastado. «${toName}» no tiene esta categoría: elige dónde cuenta.`
                      : source.transferable < 0
                        ? 'Déficit del mes anterior'
                        : 'Extra del mes anterior'}
                  </p>

                  {list.map((a, i) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <Select
                          value={a.destCategoryId}
                          onValueChange={(v) =>
                            updateAlloc(source.key, a.id, {
                              destCategoryId: v as string
                            })
                          }
                        >
                          <SelectTrigger aria-label={`Destino ${i + 1} de ${source.name}`}>
                            <SelectValue>
                              {(val) =>
                                destinations.find((d) => d.categoryId === val)
                                  ?.name ?? 'Destino'
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {destinations.map((d) => (
                              <SelectItem
                                key={d.categoryId}
                                value={d.categoryId}
                              >
                                {d.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div
                        role="group"
                        aria-label={`Cómo repartir el destino ${i + 1} de ${source.name}`}
                        className="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-muted/50 p-0.5"
                      >
                        {(['percent', 'fixed'] as AllocMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              updateAlloc(source.key, a.id, { mode: m })
                            }
                            aria-label={m === 'percent' ? 'Porcentaje' : 'Monto'}
                            aria-pressed={a.mode === m}
                            className={cn(
                              'max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-md px-2.5 py-1 text-xs font-bold transition-all',
                              a.mode === m
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            )}
                          >
                            {m === 'percent' ? '%' : 'Monto'}
                          </button>
                        ))}
                      </div>
                      <DecimalInput
                        value={a.value}
                        onValueChange={(value) => updateAlloc(source.key, a.id, { value })}
                        placeholder={a.mode === 'percent' ? '0' : '0,00'}
                        aria-label={`Cuánto pasa al destino ${i + 1} de ${source.name}`}
                        className="min-w-16 flex-1 sm:w-20 sm:flex-none"
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeAlloc(source.key, a.id)}
                        aria-label={`Quitar destino ${i + 1} de ${source.name}`}
                        className="[--touch-inset-x:initial]"
                      >
                        <TrashIcon className="size-4" />
                      </Button>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => addAlloc(source.key)}
                      disabled={destinations.length === 0}
                    >
                      <PlusIcon className="size-4" /> Agregar destino
                    </Button>
                    <span
                      className={cn(
                        'min-w-0 text-xs tabular-nums wrap-anywhere',
                        over
                          ? 'font-bold text-destructive'
                          : 'text-muted-foreground'
                      )}
                    >
                      {over
                        ? 'Excede lo disponible'
                        : Math.abs(unassigned) <= EPS
                          ? 'Todo repartido'
                          : source.kind === 'extra'
                            ? `Se queda en «${fromName}»: ${formatMoney(unassigned, source.currency)}`
                            : `Sin asignar: ${formatMoney(unassigned, source.currency)}`}
                    </span>
                  </div>
                </div>
              )
            })}

            {destinations.length === 0 && sources.length > 0 && (
              <p className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-muted-foreground">
                «{toName}» no tiene presupuestos, así que no hay a dónde pasar estos
                montos. El extra se queda en «{fromName}».
              </p>
            )}

            {ratesMissing && (
              <p className="rounded-lg border border-dashed border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                Faltan tasas de cambio para convertir estos montos. Inténtalo cuando carguen.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={handleApplyClick} disabled={anyOver || ratesMissing}>
              Aplicar plantilla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Montos sin asignar</AlertDialogTitle>
            <AlertDialogDescription>
              El extra sin asignar se queda en «{fromName}» y lo tendrás ahí si vuelves. El
              gasto sin asignar no contará en ningún presupuesto de «{toName}», pero sigue en
              tus movimientos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-1.5">
            {pendingSources.map((source) => {
              const Icon = getCategoryIcon(source.icon)
              const unassigned =
                source.transferable -
                sumFor(source.key, source.transferable)
              return (
                <div
                  key={source.key}
                  className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg border border-border/50 bg-muted/20 px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2 text-sm font-bold">
                    <Icon
                      className="size-4 shrink-0"
                      style={source.color ? { color: source.color } : undefined}
                    />
                    <span className="truncate">
                      {source.name} ({source.kind === 'spent' ? 'gastado' : 'extra'})
                    </span>
                  </span>
                  <span className="ml-auto min-w-0 text-right text-xs font-bold tabular-nums text-destructive wrap-anywhere">
                    {formatMoney(unassigned, source.currency)}
                  </span>
                </div>
              )
            })}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleApply}>
              Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
