import type { useRates } from '@/hooks/useRates'
import { LastKnownRateNotice } from '@/components/LastKnownRateNotice'
import { ClockIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

interface SectionHeaderProps {
  title: string
  /** El título queda solo para lectores de pantalla. */
  titleHidden?: boolean
  ratesState: Pick<
    ReturnType<typeof useRates>,
    'rates' | 'loading' | 'isStale' | 'isOffline' | 'lastKnownDay' | 'formatLastUpdate'
  >
}

/**
 * Encabezado de todas las secciones: el título y una línea con la fecha de las tasas, o el
 * aviso de la Última tasa conocida. La línea reserva su alto para no mover el contenido.
 */
export function SectionHeader({ title, titleHidden = false, ratesState }: SectionHeaderProps) {
  const { rates, loading, isStale, isOffline, lastKnownDay, formatLastUpdate } = ratesState
  const isCurrent = rates.lastUpdate !== '---' && !isStale && !isOffline && !lastKnownDay

  return (
    <header
      className={cn(
        'flex flex-col gap-1',
        titleHidden ? 'items-center' : 'sm:flex-row sm:items-center sm:gap-3'
      )}
    >
      <h1 className={titleHidden ? 'sr-only' : 'text-2xl font-black tracking-tighter'}>{title}</h1>
      <div className="flex min-h-5 items-center text-sm">
        {isCurrent && (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <ClockIcon className="size-4 shrink-0 text-primary" />
            <span>Tasas del {formatLastUpdate(rates.lastUpdate)}</span>
          </p>
        )}
        <LastKnownRateNotice day={lastKnownDay} isOffline={isOffline} loading={loading} />
      </div>
    </header>
  )
}
