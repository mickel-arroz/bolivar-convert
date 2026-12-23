import { CurrencyId, getCurrency } from '@/constants/currencies'

const NBSP = '\u00a0'

export interface NumberFormatOptions {
  minDecimals?: number
  maxDecimals?: number
  /** Los positivos llevan «+». */
  signed?: boolean
}

function signAndDigits(value: number, options: Intl.NumberFormatOptions, signed = false) {
  const safe = Number.isFinite(value) ? value : 0
  const digits = Math.abs(safe).toLocaleString('es-VE', options)
  const roundsToZero = !/[1-9]/.test(digits)
  const sign = roundsToZero ? '' : safe < 0 ? '−' : signed ? '+' : ''
  return { sign, digits }
}

/** Un número sin símbolo: «1.015,76». */
export function formatNumber(
  value: number,
  { minDecimals = 2, maxDecimals = minDecimals, signed }: NumberFormatOptions = {},
  symbol = ''
): string {
  const { sign, digits } = signAndDigits(
    value,
    { minimumFractionDigits: minDecimals, maximumFractionDigits: maxDecimals },
    signed
  )
  return `${sign}${symbol}${digits}`
}

/**
 * Un monto con el símbolo de su moneda y el signo delante: «$ 6.858,59», «−$ 185,00».
 * Símbolo y monto van unidos por un espacio de no separación: nunca se parten en dos líneas.
 */
export function formatMoney(
  value: number,
  currency: CurrencyId,
  options?: NumberFormatOptions
): string {
  return formatNumber(value, options, `${getCurrency(currency).symbol}${NBSP}`)
}

/** Una tasa en bolívares por unidad: «Bs. 1.015,76», o «---» si no hay tasa. */
export function formatRate(rate: string | number | undefined, options?: NumberFormatOptions): string {
  const value = typeof rate === 'number' ? rate : parseFloat(rate ?? '')
  return Number.isFinite(value) ? formatMoney(value, 'VES', options) : '---'
}

/** Una proporción (0.25) como porcentaje con su «%» pegado: «25%», o «12,5%» con decimales. */
export function formatPercent(
  ratio: number,
  { minDecimals = 0, ...options }: NumberFormatOptions = {}
): string {
  return `${formatNumber(ratio * 100, { minDecimals, ...options })}%`
}

/** Un número abreviado para los ejes de las gráficas: «1,5 M». */
export function formatCompact(value: number): string {
  const { sign, digits } = signAndDigits(value, { notation: 'compact', maximumFractionDigits: 1 })
  return `${sign}${digits}`
}
