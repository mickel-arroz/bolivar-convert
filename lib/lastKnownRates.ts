const STORAGE_KEY = 'bolivar_convert_last_known_rates'
const TIME_ZONE = 'America/Caracas'

export interface RatesResponse {
  bcvUsd?: number | null
  bcvEur?: number | null
  binanceUsdAvg?: number | null
  lastUpdate?: string | null
  previous?: Pick<RatesResponse, 'bcvUsd' | 'bcvEur' | 'binanceUsdAvg'> | null
}

/** `lastUpdate` puede venir solo como fecha; a medianoche UTC en Caracas sería el día anterior. */
const toDate = (lastUpdate: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}$/.test(lastUpdate) ? `${lastUpdate}T12:00:00-04:00` : lastUpdate)

const hasDate = (data: RatesResponse | null) =>
  typeof data?.lastUpdate === 'string' && !isNaN(toDate(data.lastUpdate).getTime())

/** Guarda la Última tasa conocida. Sin fecha no se guarda: siempre se muestra con ella. */
export function saveLastKnownRates(data: RatesResponse) {
  if (!hasDate(data)) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    /* ignore */
  }
}

export function readLastKnownRates(): RatesResponse | null {
  try {
    const data: RatesResponse | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return hasDate(data) ? data : null
  } catch {
    return null
  }
}

/** «23 dic», con el año solo si no es el actual. */
export function formatRateDay(lastUpdate: string): string {
  const yearOf = (date: Date) => date.toLocaleDateString('es', { year: 'numeric', timeZone: TIME_ZONE })
  const date = toDate(lastUpdate)
  return date.toLocaleDateString('es', {
    day: 'numeric',
    month: 'short',
    year: yearOf(date) === yearOf(new Date()) ? undefined : 'numeric',
    timeZone: TIME_ZONE,
  })
}
