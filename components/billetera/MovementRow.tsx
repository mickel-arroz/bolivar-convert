'use client'

import { createElement, ReactNode } from 'react'
import { Account, Category, Goal } from '@/hooks/useWallet'
import { CATEGORY_ICON_MAP, ACCOUNT_ICON_MAP, getAccountIcon } from '@/constants/walletCategories'
import { DEFAULT_ACCOUNT_COLOR, textColor } from '@/constants/walletColors'
import {
  TransferIcon,
  TemplateIcon,
  DotsIcon,
  WalletIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { resolveCommission, parseSigned, parseAmount } from '@/lib/wallet/compute'
import { FeedItem } from './feed'
import { formatMoney, formatNumber } from './format'

interface MovementRowProps {
  item: FeedItem
  accountById: Map<string, Account>
  categoryById: Map<string, Category>
  goalById: Map<string, Goal>
  onOpen: () => void
}

interface RowButtonProps {
  onClick: () => void
  icon: ReactNode
  children: ReactNode
}

/** Si el nombre y el monto no caben juntos, el monto baja a otra línea. */
function RowButton({ onClick, icon, children }: RowButtonProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border/50 bg-card px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">{children}</span>
    </button>
  )
}

export function MovementRow({
  item,
  accountById,
  categoryById,
  goalById,
  onOpen,
}: MovementRowProps) {
  if (item.kind === 'budgetTransfer') {
    const bt = item.budgetTransfer
    const from = categoryById.get(bt.fromCategoryId)
    const to = categoryById.get(bt.toCategoryId)
    const FromIcon = CATEGORY_ICON_MAP[from?.icon ?? 'other'] ?? DotsIcon
    const ToIcon = CATEGORY_ICON_MAP[to?.icon ?? 'other'] ?? DotsIcon
    const extra = parseSigned(bt.extra)
    const spent = parseAmount(bt.spent)
    const net = extra - spent
    return (
      <RowButton
        onClick={onOpen}
        icon={
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <TemplateIcon className="size-4" />
          </span>
        }
      >
        <span className="block min-w-0 flex-1 basis-28">
          <span className="block truncate text-sm font-bold">
            Traspaso a{' '}
            <span style={to?.color ? { color: textColor(to.color) } : undefined}>{to?.name ?? 'presupuesto'}</span>
          </span>
          <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            <FromIcon className="size-3 shrink-0" />
            <span className="truncate">{from?.name ?? '—'}</span>
            <span className="px-0.5">→</span>
            <ToIcon className="size-3 shrink-0" />
            <span className="truncate">{to?.name ?? '—'}</span>
          </span>
        </span>
        <span className="ml-auto block text-right">
          <span
            className={cn(
              'block text-sm font-black tabular-nums',
              net < 0 ? 'text-destructive' : 'text-green-700 dark:text-green-400'
            )}
          >
            {formatMoney(net, bt.currency, { signed: true })}
          </span>
          {extra !== 0 && spent > 0 && (
            <span className="block text-xs text-muted-foreground tabular-nums">
              Extra {formatMoney(extra, bt.currency, { signed: true })}
            </span>
          )}
          {spent > 0 && (
            <span className="block text-xs text-muted-foreground tabular-nums">
              Gasto −{formatMoney(spent, bt.currency)}
            </span>
          )}
        </span>
      </RowButton>
    )
  }

  if (item.kind === 'transfer') {
    const tr = item.transfer
    const from = accountById.get(tr.fromAccountId)
    const to = accountById.get(tr.toAccountId)
    const FromIcon = ACCOUNT_ICON_MAP[from?.icon ?? 'wallet'] ?? WalletIcon
    const ToIcon = ACCOUNT_ICON_MAP[to?.icon ?? 'wallet'] ?? WalletIcon
    const trCommission = resolveCommission(parseFloat(tr.fromAmount), tr.commission, tr.commissionType)
    return (
      <RowButton
        onClick={onOpen}
        icon={
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <TransferIcon className="size-4" />
          </span>
        }
      >
        <span className="block min-w-0 flex-1 basis-28">
          <span className="block truncate text-sm font-bold">Traspaso</span>
          <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            <FromIcon className="size-3 shrink-0" />
            <span className="truncate">{from?.name ?? '—'}</span>
            <span className="px-0.5">→</span>
            <ToIcon className="size-3 shrink-0" />
            <span className="truncate">{to?.name ?? '—'}</span>
          </span>
        </span>
        <span className="ml-auto block text-right">
          <span className="block text-sm font-black tabular-nums">
            {to ? formatMoney(parseFloat(tr.toAmount), to.currency) : '—'}
          </span>
          {from && (
            <span className="block text-xs text-muted-foreground tabular-nums">
              −{formatMoney(parseFloat(tr.fromAmount), from.currency)}
            </span>
          )}
          {from && trCommission > 0 && (
            <span className="block text-xs text-destructive tabular-nums">
              Comis. −{formatMoney(trCommission, from.currency)}
            </span>
          )}
        </span>
      </RowButton>
    )
  }

  if (item.kind === 'goalMovement') {
    const m = item.movement
    const goal = goalById.get(m.goalId)
    if (m.direction === 'transfer') {
      const toGoal = goalById.get(m.toGoalId)
      const toAccent = toGoal?.color ?? DEFAULT_ACCOUNT_COLOR
      return (
        <RowButton
          onClick={onOpen}
          icon={
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: `color-mix(in oklch, ${toAccent} 18%, transparent)`, color: toAccent }}
            >
              <TransferIcon className="size-4" />
            </span>
          }
        >
          <span className="block min-w-0 flex-1 basis-28">
            <span className="block truncate text-sm font-bold">
              <span style={{ color: textColor(goal?.color ?? DEFAULT_ACCOUNT_COLOR) }}>
                {goal?.name ?? 'Plan de ahorro'}
              </span>{' '}
              → <span style={{ color: textColor(toAccent) }}>{toGoal?.name ?? 'Plan de ahorro'}</span>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              Entre planes{m.note ? ` · ${m.note}` : ''}
            </span>
          </span>
          <span className="ml-auto block text-right">
            <span className="block text-sm font-black tabular-nums">
              {goal ? formatMoney(m.amount, goal.currency) : formatNumber(m.amount)}
            </span>
            <span className="block text-xs text-muted-foreground">Apartado</span>
          </span>
        </RowButton>
      )
    }
    const account = accountById.get(m.accountId)
    const accent = goal?.color ?? DEFAULT_ACCOUNT_COLOR
    const AccIcon = ACCOUNT_ICON_MAP[account?.icon ?? 'wallet'] ?? WalletIcon
    const isIn = m.direction === 'in'
    return (
      <RowButton
        onClick={onOpen}
        icon={
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `color-mix(in oklch, ${accent} 18%, transparent)`, color: accent }}
          >
            {createElement(getAccountIcon(goal?.icon), { className: 'size-4' })}
          </span>
        }
      >
        <span className="block min-w-0 flex-1 basis-28">
          <span className="block truncate text-sm font-bold">
            {isIn ? 'Aporte a' : 'Retiro de'}{' '}
            <span style={{ color: textColor(accent) }}>{goal?.name ?? 'Plan de ahorro'}</span>
          </span>
          <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            <AccIcon className="size-3 shrink-0" />
            <span className="truncate">
              {account?.name ?? '—'}
              {m.note && ` · ${m.note}`}
            </span>
          </span>
        </span>
        <span className="ml-auto block text-right">
          <span className="block text-sm font-black tabular-nums">
            {account ? formatMoney(m.amount, account.currency) : formatNumber(m.amount)}
          </span>
          <span className="block text-xs text-muted-foreground">{isIn ? 'Apartado' : 'Disponible'}</span>
        </span>
      </RowButton>
    )
  }

  const tx = item.tx
  const account = accountById.get(tx.accountId)
  const category = categoryById.get(tx.categoryId)
  const Icon = CATEGORY_ICON_MAP[category?.icon ?? 'other'] ?? DotsIcon
  const AccIcon = ACCOUNT_ICON_MAP[account?.icon ?? 'wallet'] ?? WalletIcon
  const isIncome = tx.type === 'income'
  const txCommission = resolveCommission(parseFloat(tx.amount), tx.commission, tx.commissionType)

  return (
    <RowButton
      onClick={onOpen}
      icon={
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full',
            isIncome ? 'bg-green-500/10 text-green-700 dark:text-green-400' : 'bg-muted text-muted-foreground'
          )}
          style={!isIncome && category?.color ? { color: category.color } : undefined}
        >
          <Icon className="size-4" />
        </span>
      }
    >
      <span className="block min-w-0 flex-1 basis-28">
        <span className="block truncate text-sm font-bold">{category?.name ?? 'Sin categoría'}</span>
        <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <AccIcon className="size-3 shrink-0" />
          <span className="truncate">
            {account?.name ?? '—'}
            {tx.note && ` · ${tx.note}`}
          </span>
        </span>
      </span>
      <span className="ml-auto block text-right">
        <span
          className={cn(
            'block text-sm font-black tabular-nums',
            isIncome ? 'text-green-700 dark:text-green-400' : 'text-destructive'
          )}
        >
          {isIncome ? '+' : '−'}
          {account ? formatMoney(parseFloat(tx.amount), account.currency) : formatNumber(parseFloat(tx.amount))}
        </span>
        {account && txCommission > 0 && (
          <span className="block text-xs text-destructive tabular-nums">
            Comis. −{formatMoney(txCommission, account.currency)}
          </span>
        )}
      </span>
    </RowButton>
  )
}
