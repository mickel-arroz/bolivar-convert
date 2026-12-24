'use client'

import { ReactNode } from 'react'
import { CommissionType, TransferRateSource, WalletState, formatMonthLabel } from '@/hooks/useWallet'
import { CurrencyId } from '@/constants/currencies'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { PencilIcon, TrashIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { parseAmount, parseSigned, resolveCommission } from '@/lib/wallet/compute'
import { DetailRow } from './DetailRow'
import { FeedItem } from './feed'
import { formatDate, formatMoney, formatNumber, formatPercent } from './format'

interface MovementDetailDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Falso cuando se cierra para abrir otra modal: el foco es de esa. */
  returnFocus: boolean
  item: FeedItem | null
  state: WalletState
  onEdit: (item: FeedItem) => void
  onDelete: (item: FeedItem) => void
}

interface MovementDetail {
  title: string
  figure: string
  figureCaption?: string
  figureClass?: string
  rows: { label: string; value: ReactNode }[]
  note?: string
}

const RATE_LABEL: Record<TransferRateSource, string> = {
  bcvUsd: 'BCV',
  bcvEur: 'BCV',
  binanceUsdAvg: 'Binance',
  custom: 'Personalizada',
}

const POSITIVE = 'text-green-700 dark:text-green-400'

/** Los traspasos entre cuentas no se editan; los de presupuestos y los de un plan completado, nada. */
function movementActions(item: FeedItem): { edit: boolean; remove: boolean } {
  switch (item.kind) {
    case 'tx':
      return { edit: true, remove: true }
    case 'transfer':
      return { edit: false, remove: true }
    case 'goalMovement': {
      const allowed = item.movement.direction !== 'transfer' || !item.movement.locked
      return { edit: allowed, remove: allowed }
    }
    case 'budgetTransfer':
      return { edit: false, remove: false }
  }
}

const money = (value: number, currency?: CurrencyId, signed = false) =>
  currency ? formatMoney(value, currency, { signed }) : formatNumber(value, { signed })

function commissionRows(
  amount: number,
  commission: string | undefined,
  type: CommissionType | undefined,
  currency: CurrencyId | undefined
) {
  const total = resolveCommission(amount, commission, type)
  if (total <= 0) return []
  const value =
    type === 'fixed'
      ? money(total, currency)
      : `${formatPercent(parseAmount(commission) / 100, { maxDecimals: 2 })} (${money(total, currency)})`
  return [{ label: 'Comisión', value }]
}

function describeMovement(item: FeedItem, state: WalletState): MovementDetail {
  const account = (id: string) => state.accounts.find((a) => a.id === id)
  const categoryName = (id: string) => state.categories.find((c) => c.id === id)?.name
  const goal = (id: string) => state.goals.find((g) => g.id === id)
  const date = { label: 'Fecha', value: formatDate(item.date) }

  if (item.kind === 'tx') {
    const { tx } = item
    const acc = account(tx.accountId)
    const amount = parseAmount(tx.amount)
    const isIncome = tx.type === 'income'
    return {
      title: isIncome ? 'Ingreso' : 'Gasto',
      figure: money(isIncome ? amount : -amount, acc?.currency, true),
      figureClass: isIncome ? POSITIVE : 'text-destructive',
      rows: [
        { label: 'Categoría', value: categoryName(tx.categoryId) ?? 'Sin categoría' },
        { label: 'Cuenta', value: acc?.name ?? '—' },
        ...commissionRows(amount, tx.commission, tx.commissionType, acc?.currency),
        date,
      ],
      note: tx.note,
    }
  }

  if (item.kind === 'transfer') {
    const { transfer } = item
    const from = account(transfer.fromAccountId)
    const to = account(transfer.toAccountId)
    const sent = parseAmount(transfer.fromAmount)
    return {
      title: 'Traspaso entre cuentas',
      figure: money(parseAmount(transfer.toAmount), to?.currency),
      figureCaption: 'Recibido',
      rows: [
        { label: 'Desde', value: from?.name ?? '—' },
        { label: 'Hacia', value: to?.name ?? '—' },
        { label: 'Enviado', value: money(sent, from?.currency) },
        ...(transfer.rate
          ? [
              {
                label: 'Tasa usada',
                value: `${RATE_LABEL[transfer.rate.source]} · ${formatNumber(parseAmount(transfer.rate.value), { maxDecimals: 4 })}`,
              },
            ]
          : []),
        ...commissionRows(sent, transfer.commission, transfer.commissionType, from?.currency),
        date,
      ],
      note: transfer.note,
    }
  }

  if (item.kind === 'goalMovement') {
    const m = item.movement
    const plan = goal(m.goalId)
    if (m.direction === 'transfer') {
      return {
        title: 'Movimiento entre planes',
        figure: money(m.amount, plan?.currency),
        rows: [
          { label: 'Desde', value: plan?.name ?? 'Plan de ahorro' },
          { label: 'Hacia', value: goal(m.toGoalId)?.name ?? 'Plan de ahorro' },
          date,
        ],
        note: m.note,
      }
    }
    const acc = account(m.accountId)
    return {
      title: m.direction === 'in' ? 'Aporte a un plan' : 'Retiro de un plan',
      figure: money(m.amount, acc?.currency),
      rows: [
        { label: 'Plan', value: plan?.name ?? 'Plan de ahorro' },
        { label: 'Cuenta', value: acc?.name ?? '—' },
        ...(m.unattributed > 0
          ? [{ label: 'Dinero sin cuenta', value: money(m.unattributed, acc?.currency) }]
          : []),
        date,
      ],
      note: m.note,
    }
  }

  const bt = item.budgetTransfer
  const extra = parseSigned(bt.extra)
  const spent = parseAmount(bt.spent)
  const budgetName = (categoryId: string, templateId: string) =>
    [categoryName(categoryId) ?? '—', state.budgetTemplates.find((t) => t.id === templateId)?.name]
      .filter(Boolean)
      .join(' · ')
  return {
    title: 'Traspaso entre presupuestos',
    figure: money(extra - spent, bt.currency, true),
    figureClass: extra - spent < 0 ? 'text-destructive' : POSITIVE,
    rows: [
      { label: 'Desde', value: budgetName(bt.fromCategoryId, bt.fromTemplateId) },
      { label: 'Hacia', value: budgetName(bt.toCategoryId, bt.toTemplateId) },
      { label: 'Mes', value: formatMonthLabel(bt.month) },
      { label: 'Extra', value: money(extra, bt.currency, true) },
      { label: 'Gasto', value: money(-spent, bt.currency) },
      date,
    ],
  }
}

export function MovementDetailDialog({
  open,
  onOpenChange,
  returnFocus,
  item,
  state,
  onEdit,
  onDelete,
}: MovementDetailDialogProps) {
  if (!item) return null

  const { title, figure, figureCaption, figureClass, rows, note } = describeMovement(item, state)
  const actions = movementActions(item)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="mb-4">
          <p className={cn('text-3xl font-black tracking-tight wrap-anywhere tabular-nums', figureClass)}>
            {figure}
          </p>
          {figureCaption && <p className="text-xs text-muted-foreground">{figureCaption}</p>}
        </div>

        <div className="flex flex-col divide-y divide-border/60">
          {rows.map((row) => (
            <DetailRow key={row.label} {...row} />
          ))}
          {note && (
            <div className="py-2 text-sm">
              <p className="mb-1 text-muted-foreground">Nota</p>
              <p className="whitespace-pre-line wrap-anywhere">{note}</p>
            </div>
          )}
        </div>

        {(actions.edit || actions.remove) && (
          <DialogFooter className="sm:justify-between">
            {actions.remove && (
              <Button
                variant="outline"
                onClick={() => onDelete(item)}
                className="text-destructive hover:text-destructive"
              >
                <TrashIcon className="size-4" /> Eliminar
              </Button>
            )}
            {actions.edit && (
              <Button onClick={() => onEdit(item)}>
                <PencilIcon className="size-4" /> Editar
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
