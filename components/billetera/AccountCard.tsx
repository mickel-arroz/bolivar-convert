'use client'

import { createElement } from 'react'
import type { Account } from '@/hooks/useWallet'
import type { Rates } from '@/constants/rates'
import { accountConversions } from '@/lib/wallet/accountConversions'
import { getCurrency } from '@/constants/currencies'
import { getAccountIcon } from '@/constants/walletCategories'
import { DEFAULT_ACCOUNT_COLOR } from '@/constants/walletColors'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AlertIcon, PencilIcon, TrashIcon, TargetIcon, WalletIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { formatMoney } from './format'

interface AccountCardProps {
  account: Account
  /** **Disponible**: la cifra grande, lo que se puede gastar hoy. */
  available: number
  /** **En planes**: lo apartado en planes de ahorro desde esta cuenta. */
  inGoals: number
  /** Tasas para mostrar las conversiones del Disponible. Sin ellas, la tarjeta no las muestra. */
  rates?: Rates
  onEdit: () => void
  onDelete: () => void
}

/**
 * Tarjeta de una cuenta en el tab Resumen.
 *
 * Muestra el **Disponible** en grande y el **En planes** debajo. La línea de En planes
 * solo se renderiza cuando hay algo apartado, igual que el desglose por prioridad
 * omite las prioridades vacías: una cuenta sin planes se ve como siempre (ADR 0002).
 */
export function AccountCard({
  account,
  available,
  inGoals,
  rates,
  onEdit,
  onDelete,
}: AccountCardProps) {
  const accent = account.color ?? DEFAULT_ACCOUNT_COLOR
  const conversions = rates ? accountConversions(available, account.currency, rates) : []

  return (
    <Card style={{ boxShadow: `0 0 0 2px color-mix(in oklch, ${accent} 40%, transparent)` }}>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex size-9 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: `color-mix(in oklch, ${accent} 18%, transparent)`,
                color: accent,
              }}
            >
              {createElement(getAccountIcon(account.icon), { className: 'size-4' })}
            </div>
            <div className="min-w-0">
              <p className="truncate font-bold">{account.name}</p>
              <p className="text-xs text-muted-foreground">{getCurrency(account.currency).label}</p>
            </div>
          </div>
          <div className="flex items-center">
            <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label="Editar cuenta">
              <PencilIcon className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label="Eliminar cuenta">
              <TrashIcon className="size-4" />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <p
            data-testid="account-available"
            className={cn(
              'text-2xl font-black tabular-nums',
              available < 0 ? 'text-destructive' : 'text-foreground'
            )}
          >
            {formatMoney(available, account.currency)}
          </p>
          {conversions.length > 0 && (
            <div data-testid="account-conversions" className="flex flex-wrap gap-1.5 py-1">
              {conversions.map((c) => (
                <span
                  key={`${c.currency}-${c.source}`}
                  className="rounded-full bg-muted/60 px-2.5 py-1 text-xs font-bold tabular-nums text-muted-foreground"
                >
                  {formatMoney(c.value, c.currency)}{' '}
                  <span className="font-medium opacity-70">{c.source}</span>
                </span>
              ))}
            </div>
          )}
          {available < -0.005 && inGoals > 0 && (
            <p className="flex items-start gap-1.5 text-xs font-semibold text-destructive">
              <AlertIcon className="mt-px size-3.5 shrink-0" />
              Tus planes apartan {formatMoney(-available, account.currency)} más de lo que hay en la
              cuenta. Corrige su saldo o retira dinero de un plan.
            </p>
          )}
          {inGoals !== 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs font-semibold text-muted-foreground">
              <p data-testid="account-total" className="flex items-center gap-1.5">
                <WalletIcon className="size-3.5 shrink-0" />
                <span className="tabular-nums">
                  Total:{' '}
                  <span className="text-foreground">
                    {formatMoney(available + inGoals, account.currency)}
                  </span>
                </span>
              </p>
              <p data-testid="account-in-goals" className="flex items-center gap-1.5">
                <TargetIcon className="size-3.5 shrink-0" />
                <span className="tabular-nums">
                  {formatMoney(inGoals, account.currency)} en planes
                </span>
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
