'use client'

import { RefreshIcon, TrendingUpIcon, WifiOffIcon } from '@/components/icons'
import { RateCard } from '@/components/cards/RateCard'
import { RateDifferenceCard } from '@/components/cards/RateDifferenceCard'
import { RateCardSkeleton } from '@/components/cards/RateCardSkeleton'
import { RateDifferenceSkeleton } from '@/components/cards/RateDifferenceSkeleton'
import { cn } from '@/lib/utils'
import { formatPercent } from '@/lib/formatNumber'
import { RATE_CARDS_CONFIG, Rates } from '@/constants/rates'
import { useRates } from '@/hooks/useRates'
import { SectionHeader } from '@/components/SectionHeader'

export function Dashboard() {
  const ratesState = useRates({ lastKnown: true })
  const { rates, previousRates, loading, isStale, isOffline, error, fetchRates } = ratesState

  // Badge de variación % (tasa actual vs. registro anterior, ya provisto por /api/rates).
  const renderBadge = (id: string) => {
    const current = parseFloat(rates[id as keyof Rates] as string)
    const prev = parseFloat(previousRates[id as keyof Rates] as string)
    if (isNaN(current) || isNaN(prev) || prev === 0) return null

    const diff = current - prev
    if (Math.abs(diff) < 0.001) return null

    const ratio = Math.abs(diff) / prev
    const isUp = diff > 0

    return (
      <div className={cn("flex items-center gap-1 text-sm font-bold tabular-nums", isUp ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")}>
        <TrendingUpIcon className={cn("w-3 h-3", !isUp && "rotate-180")} />
        <span>{formatPercent(ratio, { minDecimals: 2 })}</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 pb-2 -mt-4 md:-mt-8 animate-in fade-in zoom-in-95 duration-500">
      <SectionHeader
        title="El valor del Bolívar, preciso y al instante."
        titleClassName="text-4xl font-extrabold tracking-tight md:pb-4 md:text-6xl"
        ratesState={ratesState}
      />

      <div className="grid gap-3 md:gap-6 md:grid-cols-2 lg:grid-cols-3 w-full max-w-6xl mx-auto">
        {loading && rates.lastUpdate === '---'
          ? RATE_CARDS_CONFIG.map((card) => <RateCardSkeleton key={card.id} label={card.label} />)
          : RATE_CARDS_CONFIG.map((card) => (
            <RateCard
              key={card.id}
              label={card.label}
              icon={card.icon}
              rate={rates[card.id as keyof Rates] || '---'}
              colorClass={card.colorClass}
              badge={card.badge}
              percentageBadge={renderBadge(card.id)}
              className={card.className}
            />
          ))
        }
      </div>

      {/* Diferencia de tasas */}
      {loading && rates.lastUpdate === '---'
        ? <RateDifferenceSkeleton />
        : <RateDifferenceCard rates={rates} />
      }

      {/* 3. Estado de conexión / reintento */}
      <div className="flex flex-col items-center justify-center text-center gap-6">
        <div className="flex flex-col items-center gap-4">
          {(isStale || error) && (
            isOffline ? (
              <span className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                <WifiOffIcon className="w-4 h-4" />
                Sin conexión
              </span>
            ) : (
              <button
                onClick={() => fetchRates()}
                disabled={loading}
                className="relative touch-target flex items-center gap-2 text-sm font-medium text-primary hover:underline disabled:opacity-50 disabled:no-underline"
              >
                <RefreshIcon className={cn("w-4 h-4", loading && "animate-spin")} />
                {loading ? 'Actualizando...' : 'Reintentar actualización'}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  )
}
