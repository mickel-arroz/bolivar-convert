'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CheckIcon, CopyIcon, DollarIcon, EuroIcon, BinanceIcon } from '@/components/icons'
import { FittedAmount } from '@/components/billetera/FittedAmount'
import { InlineCopy } from '@/components/dividir/InlineCopy'
import { cn } from '@/lib/utils'
import { formatMoney, formatNumber, formatPercent } from '@/lib/formatNumber'
import type { CurrencyId } from '@/constants/currencies'
import type { RateConversion, SplitMode } from '@/hooks/useBillSplitter'
import { TAX_RATES } from '@/constants/config'

export function GrandTotalCard({
  splitMode,
  perPersonTotal,
  equalSplitPeopleCount,
  currency,
  tipIncluded,
  ivaIncluded,
  igtfIncluded,
  tipValue,
  ivaValue,
  igtfValue,
  rawTotal,
  grandTotal,
  conversions,
  handleCopy,
  copied,
  uid,
}: {
  splitMode: SplitMode
  perPersonTotal: number | undefined
  equalSplitPeopleCount: string
  currency: CurrencyId
  tipIncluded: boolean
  ivaIncluded: boolean
  igtfIncluded: boolean
  tipValue: number
  ivaValue: number
  igtfValue: number
  rawTotal: number
  grandTotal: number
  conversions: RateConversion[]
  handleCopy: () => void
  copied: boolean
  uid: string
}) {
  const showIgtf = igtfIncluded && (currency === 'USD' || currency === 'EUR')

  return (
    <Card className="border-primary/20 bg-primary/5 backdrop-blur-sm shadow-xl dark:shadow-2xl py-0 animate-in fade-in duration-300">
      <CardContent className="px-5 py-6 flex flex-col gap-4">
        {/* Breakdown lines */}
        {(!tipIncluded && tipValue > 0) || !ivaIncluded || showIgtf ? (
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <div className="flex items-center justify-between">
              <span>Subtotal</span>
              <span className="font-mono">{formatMoney(rawTotal, currency)}</span>
            </div>
            {!tipIncluded && tipValue > 0 && (
              <div className="flex items-center justify-between">
                <span>Propina</span>
                <span className="font-mono">{formatMoney(tipValue, currency, { signed: true })}</span>
              </div>
            )}
            {!ivaIncluded && (
              <div className="flex items-center justify-between">
                <span>IVA ({formatPercent(TAX_RATES.IVA)})</span>
                <span className="font-mono">{formatMoney(ivaValue, currency, { signed: true })}</span>
              </div>
            )}
            {showIgtf && (
              <div className="flex items-center justify-between">
                <span>IGTF ({formatPercent(TAX_RATES.IGTF)})</span>
                <span className="font-mono">{formatMoney(igtfValue, currency, { signed: true })}</span>
              </div>
            )}
          </div>
        ) : null}

        {/* Gran Total and Per Person Info */}
        {splitMode === 'equal' && perPersonTotal! > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 rounded-2xl bg-primary/10 border border-primary/20 mb-2">
            <div className="flex flex-col items-start gap-1">
              <span className="text-sm font-bold text-primary">
                A cada uno le toca
              </span>
              <span className="text-xs font-medium text-foreground">
                Dividido entre {Math.max(1, parseInt(equalSplitPeopleCount) || 1)}
              </span>
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="min-w-0 flex-1">
                <FittedAmount size={2.25} className="text-right tracking-tighter text-primary">
                  {formatMoney(perPersonTotal!, currency)}
                </FittedAmount>
              </div>
              <span className="text-sm font-bold text-primary">{currency}</span>
              <InlineCopy textToCopy={formatNumber(perPersonTotal!)} className="text-primary hover:bg-primary/20" />
            </div>
          </div>
        )}

        {/* Grand total amount */}
        <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-2", splitMode === 'itemized' && "pt-3 border-t border-primary/20")}>
          <span className="text-sm font-semibold text-muted-foreground">
            Gran Total
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="min-w-0 flex-1">
              <FittedAmount size={1.875} className="text-right tracking-tighter text-primary">
                {formatMoney(grandTotal, currency)}
              </FittedAmount>
            </div>
            <span className="text-sm font-bold text-muted-foreground">{currency}</span>
            <InlineCopy textToCopy={formatNumber(grandTotal)} className="text-primary hover:bg-primary/10" />
          </div>
        </div>

        {/* Rate conversions */}
        {conversions.length > 0 && (
          <div className="flex flex-col gap-2 pt-2 border-t border-border/30">
            <p className="text-sm font-semibold text-muted-foreground">
              Equivalencias
            </p>
            <div className="flex flex-col gap-3">
              {conversions.map((conv) => (
                <div
                  key={conv.rateId}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl border backdrop-blur-sm shadow-sm transition-transform hover:scale-[1.01]',
                    conv.colorClass
                  )}
                >
                  <div className="flex items-center gap-3">
                    {conv.rateId === 'bcvUsd' && <DollarIcon className={cn("size-5", conv.textColor)} />}
                    {conv.rateId === 'bcvEur' && <EuroIcon className={cn("size-5", conv.textColor)} />}
                    {conv.rateId === 'binanceUsdAvg' && <BinanceIcon className={cn("size-5", conv.textColor)} />}
                    <span className={cn('text-sm font-bold', conv.textColor)}>
                      {conv.label}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <FittedAmount size={1.125} className={cn('text-right font-mono', conv.textColor)}>
                        {formatMoney(conv.value, conv.currency)}
                      </FittedAmount>
                    </div>
                    <InlineCopy textToCopy={formatNumber(conv.value)} className={conv.textColor} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {splitMode === 'equal' && (
          <div className="pt-2">
            <Button
              id={`${uid}-copy-equal`}
              onClick={handleCopy}
              className="w-full h-12 gap-2 text-sm font-bold rounded-xl"
              variant={copied ? "outline" : "secondary"}
            >
              {copied ? (
                <>
                  <CheckIcon className="w-4 h-4 text-green-700 dark:text-green-400" />
                  <span className="text-green-700 dark:text-green-400">Resumen copiado</span>
                </>
              ) : (
                <>
                  <CopyIcon className="w-4 h-4" />
                  Copiar resumen completo
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
