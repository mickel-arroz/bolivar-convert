'use client'

import { useMemo, useState } from 'react'
import { Account, WalletApi } from '@/hooks/useWallet'
import { Rates } from '@/constants/rates'
import { getCurrency, CURRENCIES, type CurrencyId } from '@/constants/currencies'
import { useWalletResource } from '@/hooks/useWalletResource'
import { bsPerUnit, normalize, type AccountsSummary } from '@/lib/wallet/compute'
import type { AccountFunds } from '@/hooks/useWallet'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ACCOUNTS_GRID, RESUMEN_COLUMNS, ResumenSkeleton } from './skeletons'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { PlusIcon, WalletIcon, DotsIcon, TargetIcon, InfoIcon } from '@/components/icons'
import { WalletDialogs } from './dialogs'
import { AccountCard } from './AccountCard'
import { AccountDeleteDialog } from './AccountDeleteDialog'
import { FittedAmount } from './FittedAmount'
import { MovementsSection } from './MovementsSection'
import { ResetWallet } from './ResetWallet'
import { formatMoney } from './format'
import { nextOverride, resolveDisplayCurrency } from '@/lib/wallet/displayCurrency'

const ALL_CURRENCIES: CurrencyId[] = ['VES', 'USD', 'EUR']

interface ResumenTabProps {
  wallet: WalletApi
  rates: Rates
  dialogs: WalletDialogs
}

export function ResumenTab({ wallet, rates, dialogs }: ResumenTabProps) {
  const { state, setNetWorthCurrency } = wallet
  const [pendingDelete, setPendingDelete] = useState<Account | null>(null)

  const netWorthCurrency = resolveDisplayCurrency(
    state.netWorthCurrencyOverride,
    state.displayCurrency
  )
  const handleNetWorthCurrency = (c: CurrencyId) => {
    setNetWorthCurrency(nextOverride(c, state.displayCurrency))
  }

  const { data: accountsData } = useWalletResource<AccountsSummary>(
    '/api/wallet/accounts',
    wallet.syncedVersion
  )

  const accounts = accountsData?.accounts ?? []
  const totals = accountsData?.totalsByCurrency ?? { VES: 0, USD: 0, EUR: 0 }

  const fundsById = useMemo(
    () => new Map<string, AccountFunds>((accountsData?.funds ?? []).map((f) => [f.accountId, f])),
    [accountsData]
  )

  // El Patrimonio neto incluye el dinero apartado en planes: ahorrar no empobrece
  // (ADR 0002). `inGoals` es la parte de esa cifra que no está Disponible.
  const netWorthCalc = useMemo(() => {
    const t = accountsData?.totalsByCurrency ?? { VES: 0, USD: 0, EUR: 0 }
    const g = accountsData?.inGoalsByCurrency ?? { VES: 0, USD: 0, EUR: 0 }
    const ratesAvailable = ALL_CURRENCIES.filter((c) => (t[c] ?? 0) !== 0)
      .concat(netWorthCurrency)
      .every((c) => bsPerUnit(c, rates, state.statsRateSource) > 0)
    let value = 0
    let inGoals = 0
    ALL_CURRENCIES.forEach((c) => {
      value += normalize(t[c] ?? 0, c, netWorthCurrency, rates, state.statsRateSource)
      inGoals += normalize(g[c] ?? 0, c, netWorthCurrency, rates, state.statsRateSource)
    })
    return { value, inGoals, ratesAvailable }
  }, [accountsData, netWorthCurrency, rates, state.statsRateSource])

  if (!accountsData) {
    return <ResumenSkeleton />
  }

  return (
    <div className="flex flex-col gap-6">
      <div className={RESUMEN_COLUMNS}>
        <section aria-label="Patrimonio y cuentas" className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
                  Patrimonio neto
                  <Popover>
                    <PopoverTrigger
                      aria-label="Cómo se calcula el patrimonio"
                      className="relative touch-target inline-flex cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <InfoIcon className="size-3.5" />
                    </PopoverTrigger>
                    <PopoverContent align="start" className="text-xs font-medium">
                      Suma de todas tus cuentas convertida a{' '}
                      {getCurrency(netWorthCurrency).label.toLowerCase()} con la tasa actual.
                    </PopoverContent>
                  </Popover>
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Cambiar moneda del patrimonio"
                        className="[--touch-inset-x:initial]"
                      >
                        <DotsIcon className="size-4" />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end" className="min-w-40">
                    <DropdownMenuRadioGroup
                      value={netWorthCurrency}
                      onValueChange={(v) => handleNetWorthCurrency(v as CurrencyId)}
                    >
                      {CURRENCIES.map((c) => (
                        <DropdownMenuRadioItem key={c.id} value={c.id}>
                          {c.label} ({c.symbol})
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {netWorthCalc.ratesAvailable ? (
                <div className="flex flex-col gap-0.5">
                  <FittedAmount size={1.875} className="tracking-tight">
                    {formatMoney(netWorthCalc.value, netWorthCurrency)}
                  </FittedAmount>
                  {netWorthCalc.inGoals !== 0 && (
                    <>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <TargetIcon className="size-3.5 shrink-0" />
                        <span className="tabular-nums">
                          De lo cual {formatMoney(netWorthCalc.inGoals, netWorthCurrency)} en planes
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <WalletIcon className="size-3.5 shrink-0" />
                        <span className="tabular-nums">
                          Disponible:{' '}
                          <span className="text-foreground">
                            {formatMoney(netWorthCalc.value - netWorthCalc.inGoals, netWorthCurrency)}
                          </span>
                        </span>
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-2xl font-black text-muted-foreground">
                  {getCurrency(netWorthCurrency).symbol}{' '}
                  — <span className="text-sm font-medium">tasa no disponible</span>
                </p>
              )}
              <div className="flex flex-wrap items-end gap-2">
                {CURRENCIES.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full bg-muted/60 px-2.5 py-1 text-xs font-bold tabular-nums text-muted-foreground"
                  >
                    {formatMoney(totals[c.id] ?? 0, c.id)}
                  </span>
                ))}
                <Button size="sm" className="ml-auto" onClick={dialogs.openNewAccount}>
                  <PlusIcon /> Nueva cuenta
                </Button>
              </div>
            </CardContent>
          </Card>

          {accounts.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <WalletIcon className="size-10 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">
                  Aún no tienes cuentas. Crea tu primera cuenta para empezar.
                </p>
                <Button onClick={dialogs.openNewAccount}>
                  <PlusIcon /> Crear cuenta
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className={ACCOUNTS_GRID}>
              {accounts.map((account) => {
                const funds = fundsById.get(account.id)
                return (
                  <AccountCard
                    key={account.id}
                    account={account}
                    available={funds?.available ?? 0}
                    inGoals={funds?.inGoals ?? 0}
                    rates={rates}
                    onEdit={() => dialogs.openEditAccount(account)}
                    onDelete={() => setPendingDelete(account)}
                  />
                )
              })}
            </div>
          )}
        </section>

        <MovementsSection wallet={wallet} dialogs={dialogs} rates={rates} />
      </div>

      <ResetWallet wallet={wallet} />

      <AccountDeleteDialog
        account={pendingDelete}
        onClose={() => setPendingDelete(null)}
        wallet={wallet}
      />
    </div>
  )
}
