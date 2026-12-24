'use client'

import { ComponentType, createElement, ReactNode } from 'react'
import { Account, Category, Goal } from '@/hooks/useWallet'
import { CATEGORY_ICON_MAP, ACCOUNT_ICON_MAP, getAccountIcon } from '@/constants/walletCategories'
import type { CurrencyId } from '@/constants/currencies'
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
import { formatMoney, formatOptionalMoney } from './format'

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
  title: ReactNode
  subtitle: ReactNode
  amount: string
  /** Dinero que entra (verde) o que sale (rojo). */
  tone?: 'in' | 'out'
  /** Líneas bajo el monto. */
  amountNotes?: ReactNode[]
}

const AMOUNT_TONE = { in: 'text-green-700 dark:text-green-400', out: 'text-destructive' }

type RowIcon = ComponentType<{ className?: string }>

/** Si el nombre y el monto no caben juntos, el monto baja a otra línea. */
function RowButton({ onClick, icon, title, subtitle, amount, tone, amountNotes = [] }: RowButtonProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <span className="block min-w-0 flex-1 basis-28">
          <span className="block truncate text-sm font-bold">{title}</span>
          <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">{subtitle}</span>
        </span>
        <span className="ml-auto block text-right">
          <span
            className={cn(
              'block text-sm font-black tabular-nums md:text-base',
              tone && AMOUNT_TONE[tone]
            )}
          >
            {amount}
          </span>
          {amountNotes.map(
            (note, i) =>
              note && (
                <span key={i} className="block text-xs text-muted-foreground tabular-nums">
                  {note}
                </span>
              )
          )}
        </span>
      </span>
    </button>
  )
}

interface IconCircleProps {
  className?: string
  color?: string
  /** Tiñe el fondo con `color`. */
  tinted?: boolean
  children: ReactNode
}

function IconCircle({ className, color, tinted, children }: IconCircleProps) {
  const backgroundColor = tinted ? `color-mix(in oklch, ${color} 18%, transparent)` : undefined
  return (
    <span
      className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', className)}
      style={color ? { color, backgroundColor } : undefined}
    >
      {children}
    </span>
  )
}

const MUTED = 'bg-muted text-muted-foreground'

/** «Origen → destino», cada uno con su icono. */
function Route({ from, to }: Record<'from' | 'to', { Icon: RowIcon; name: string | undefined }>) {
  return (
    <>
      <from.Icon className="size-3 shrink-0" />
      <span className="truncate">{from.name ?? '—'}</span>
      <span className="px-0.5">→</span>
      <to.Icon className="size-3 shrink-0" />
      <span className="truncate">{to.name ?? '—'}</span>
    </>
  )
}

function AccountAndNote({ account, note }: { account: Account | undefined; note: string | undefined }) {
  return (
    <>
      {createElement(accountIcon(account), { className: 'size-3 shrink-0' })}
      <span className="truncate">
        {account?.name ?? '—'}
        {note && ` · ${note}`}
      </span>
    </>
  )
}

function Commission({ amount, currency }: { amount: number; currency: CurrencyId }) {
  return <span className={AMOUNT_TONE.out}>Comis. {formatMoney(-amount, currency)}</span>
}

const accountIcon = (account: Account | undefined): RowIcon =>
  ACCOUNT_ICON_MAP[account?.icon ?? 'wallet'] ?? WalletIcon
const categoryIcon = (category: Category | undefined): RowIcon =>
  CATEGORY_ICON_MAP[category?.icon ?? 'other'] ?? DotsIcon

export function MovementRow({
  item,
  accountById,
  categoryById,
  goalById,
  onOpen,
}: MovementRowProps) {
  switch (item.kind) {
    case 'budgetTransfer': {
      const bt = item.budgetTransfer
      const from = categoryById.get(bt.fromCategoryId)
      const to = categoryById.get(bt.toCategoryId)
      const extra = parseSigned(bt.extra)
      const spent = parseAmount(bt.spent)
      const net = extra - spent
      return (
        <RowButton
          onClick={onOpen}
          icon={
            <IconCircle className={MUTED}>
              <TemplateIcon className="size-4" />
            </IconCircle>
          }
          title={
            <>
              Traspaso a{' '}
              <span style={to?.color ? { color: textColor(to.color) } : undefined}>{to?.name ?? 'presupuesto'}</span>
            </>
          }
          subtitle={
            <Route
              from={{ Icon: categoryIcon(from), name: from?.name }}
              to={{ Icon: categoryIcon(to), name: to?.name }}
            />
          }
          amount={formatMoney(net, bt.currency, { signed: true })}
          tone={net > 0 ? 'in' : net < 0 ? 'out' : undefined}
          amountNotes={[
            extra !== 0 && spent > 0 && `Extra ${formatMoney(extra, bt.currency, { signed: true })}`,
            spent > 0 && `Gasto ${formatMoney(-spent, bt.currency)}`,
          ]}
        />
      )
    }

    case 'transfer': {
      const tr = item.transfer
      const from = accountById.get(tr.fromAccountId)
      const to = accountById.get(tr.toAccountId)
      const commission = resolveCommission(parseFloat(tr.fromAmount), tr.commission, tr.commissionType)
      return (
        <RowButton
          onClick={onOpen}
          icon={
            <IconCircle className={MUTED}>
              <TransferIcon className="size-4" />
            </IconCircle>
          }
          title="Traspaso"
          subtitle={
            <Route
              from={{ Icon: accountIcon(from), name: from?.name }}
              to={{ Icon: accountIcon(to), name: to?.name }}
            />
          }
          amount={to ? formatMoney(parseFloat(tr.toAmount), to.currency) : '—'}
          amountNotes={[
            from && formatMoney(-parseFloat(tr.fromAmount), from.currency),
            from && commission > 0 && <Commission amount={commission} currency={from.currency} />,
          ]}
        />
      )
    }

    case 'goalMovement': {
      const m = item.movement
      const goal = goalById.get(m.goalId)
      const accent = goal?.color ?? DEFAULT_ACCOUNT_COLOR
      if (m.direction === 'transfer') {
        const toGoal = goalById.get(m.toGoalId)
        const toAccent = toGoal?.color ?? DEFAULT_ACCOUNT_COLOR
        return (
          <RowButton
            onClick={onOpen}
            icon={
              <IconCircle color={toAccent} tinted>
                <TransferIcon className="size-4" />
              </IconCircle>
            }
            title={
              <>
                <span style={{ color: textColor(accent) }}>{goal?.name ?? 'Plan de ahorro'}</span> →{' '}
                <span style={{ color: textColor(toAccent) }}>{toGoal?.name ?? 'Plan de ahorro'}</span>
              </>
            }
            subtitle={
              <span className="truncate">
                Entre planes
                {m.note && ` · ${m.note}`}
              </span>
            }
            amount={formatOptionalMoney(m.amount, goal?.currency)}
            amountNotes={['En planes']}
          />
        )
      }
      const account = accountById.get(m.accountId)
      const isIn = m.direction === 'in'
      return (
        <RowButton
          onClick={onOpen}
          icon={
            <IconCircle color={accent} tinted>
              {createElement(getAccountIcon(goal?.icon), { className: 'size-4' })}
            </IconCircle>
          }
          title={
            <>
              {isIn ? 'Aporte a' : 'Retiro de'}{' '}
              <span style={{ color: textColor(accent) }}>{goal?.name ?? 'Plan de ahorro'}</span>
            </>
          }
          subtitle={<AccountAndNote account={account} note={m.note} />}
          amount={formatOptionalMoney(m.amount, account?.currency)}
          amountNotes={[isIn ? 'En planes' : 'Disponible']}
        />
      )
    }

    case 'tx': {
      const { tx } = item
      const account = accountById.get(tx.accountId)
      const category = categoryById.get(tx.categoryId)
      const isIncome = tx.type === 'income'
      const amount = parseFloat(tx.amount)
      const commission = resolveCommission(amount, tx.commission, tx.commissionType)
      return (
        <RowButton
          onClick={onOpen}
          icon={
            <IconCircle
              className={isIncome ? 'bg-green-500/10 text-green-700 dark:text-green-400' : MUTED}
              color={isIncome ? undefined : category?.color}
            >
              {createElement(categoryIcon(category), { className: 'size-4' })}
            </IconCircle>
          }
          title={category?.name ?? 'Sin categoría'}
          subtitle={<AccountAndNote account={account} note={tx.note} />}
          amount={formatOptionalMoney(isIncome ? amount : -amount, account?.currency, { signed: true })}
          tone={isIncome ? 'in' : 'out'}
          amountNotes={[
            account && commission > 0 && <Commission amount={commission} currency={account.currency} />,
          ]}
        />
      )
    }
  }
}
