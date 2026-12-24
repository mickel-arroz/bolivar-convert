import type { CurrencyId } from '@/constants/currencies'
import { formatMoney, formatNumber, type NumberFormatOptions } from '@/lib/formatNumber'

export { formatCompact, formatMoney, formatNumber, formatPercent, formatRate } from '@/lib/formatNumber'

/** Un monto cuya cuenta o plan puede ya no existir: sin moneda, solo el número. */
export const formatOptionalMoney = (
  value: number,
  currency: CurrencyId | undefined,
  options?: NumberFormatOptions
) => (currency ? formatMoney(value, currency, options) : formatNumber(value, options))

/** Formatea una fecha 'YYYY-MM-DD' o ISO a 'dd mmm yyyy' (en UTC para evitar desfases). */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Fecha de hoy como 'YYYY-MM-DD' para inicializar inputs de tipo date. */
export function todayInputValue(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' })
}
