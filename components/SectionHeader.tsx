import type { useRates } from '@/hooks/useRates'
import { LastKnownRateNotice } from '@/components/LastKnownRateNotice'
import { ClockIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

export const TITLE_CLASS =
  'bg-linear-to-br from-foreground to-muted-foreground bg-clip-text font-black tracking-tighter text-transparent'

interface SectionHeaderProps {
  title: string
  titleClassName?: string
  ratesState: Pick<
    ReturnType<typeof useRates>,
    'rates' | 'loading' | 'isStale' | 'isOffline' | 'lastKnownDay' | 'formatLastUpdate'
  >
}

/**
 * Encabezado de todas las secciones: la fecha de las tasas, o el aviso de la Última tasa
 * conocida, y debajo el título. La fecha reserva su alto para no mover el contenido.
 */
export function SectionHeader({ title, titleClassName, ratesState }: SectionHeaderProps) {
  const { rates, loading, isStale, isOffline, lastKnownDay, formatLastUpdate } = ratesState
  const isCurrent = rates.lastUpdate !== '---' && !isStale && !isOffline && !lastKnownDay

  return (
    <header className="flex flex-col items-center gap-3 text-center">
      <div className="flex min-h-9 items-center text-sm">
        {isCurrent && (
          <p className="flex items-center gap-2 rounded-lg border border-border/50 bg-secondary/50 px-4 py-2 text-muted-foreground">
            <ClockIcon className="size-4 shrink-0 text-primary" />
            <span>Tasas del {formatLastUpdate(rates.lastUpdate)}</span>
          </p>
        )}
        <LastKnownRateNotice day={lastKnownDay} isOffline={isOffline} loading={loading} />
      </div>
      <h1 className={cn(TITLE_CLASS, 'px-1 pb-1 text-4xl text-balance md:text-5xl', titleClassName)}>{title}</h1>
    </header>
  )
}
