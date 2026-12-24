import { describe, it, expect } from 'vitest'
import {
  formatCompact,
  formatMoney,
  formatNumber,
  formatPercent,
  formatRate,
} from '@/lib/formatNumber'
import { toCopyableAmount } from '@/lib/copyAmount'

const NBSP = '\u00a0'
const plain = (s: string) => s.replaceAll(NBSP, ' ')

describe('formatMoney', () => {
  it('usa punto de miles y coma decimal en todas las monedas', () => {
    expect(plain(formatMoney(1015.76, 'VES'))).toBe('Bs. 1.015,76')
    expect(plain(formatMoney(6858.59, 'USD'))).toBe('$ 6.858,59')
    expect(plain(formatMoney(1234567.8, 'EUR'))).toBe('€ 1.234.567,80')
  })

  it('pone el signo menos delante del símbolo', () => {
    expect(plain(formatMoney(-185, 'USD'))).toBe('−$ 185,00')
    expect(plain(formatMoney(-1015.76, 'VES'))).toBe('−Bs. 1.015,76')
  })

  it('con signo, los positivos llevan «+» y el cero ninguno', () => {
    expect(plain(formatMoney(40, 'USD', { signed: true }))).toBe('+$ 40,00')
    expect(plain(formatMoney(-10, 'USD', { signed: true }))).toBe('−$ 10,00')
    expect(plain(formatMoney(0, 'USD', { signed: true }))).toBe('$ 0,00')
  })

  it('un monto que se redondea a cero no lleva signo', () => {
    expect(plain(formatMoney(-0.001, 'USD'))).toBe('$ 0,00')
    expect(plain(formatMoney(0.001, 'USD', { signed: true }))).toBe('$ 0,00')
  })

  it('símbolo y monto no se separan en dos líneas', () => {
    expect(formatMoney(1, 'USD')).toBe(`$${NBSP}1,00`)
  })

  it('un valor inválido se muestra como cero', () => {
    expect(plain(formatMoney(NaN, 'USD'))).toBe('$ 0,00')
  })
})

describe('formatNumber', () => {
  it('por defecto muestra dos decimales, sin símbolo', () => {
    expect(formatNumber(1015.7)).toBe('1.015,70')
    expect(formatNumber(-1015.7)).toBe('−1.015,70')
  })

  it('admite otros decimales, sin ceros de relleno', () => {
    expect(formatNumber(12.5, { minDecimals: 0, maxDecimals: 4 })).toBe('12,5')
    expect(formatNumber(389.94612, { maxDecimals: 4 })).toBe('389,9461')
    expect(formatNumber(1015.76, { minDecimals: 1, maxDecimals: 1 })).toBe('1.015,8')
  })
})

describe('formatRate', () => {
  it('muestra en bolívares una tasa recibida como texto o número', () => {
    expect(plain(formatRate('1015.76'))).toBe('Bs. 1.015,76')
    expect(plain(formatRate(389.9))).toBe('Bs. 389,90')
    expect(plain(formatRate('36.1234', { maxDecimals: 4 }))).toBe('Bs. 36,1234')
  })

  it('sin tasa muestra «---»', () => {
    expect(formatRate('---')).toBe('---')
    expect(formatRate('')).toBe('---')
    expect(formatRate(undefined)).toBe('---')
  })
})

describe('formatPercent', () => {
  it('muestra una proporción como porcentaje entero con el «%» pegado', () => {
    expect(formatPercent(0.25)).toBe('25%')
    expect(formatPercent(0.376)).toBe('38%')
    expect(formatPercent(1.2)).toBe('120%')
    expect(formatPercent(-0.1)).toBe('−10%')
  })

  it('admite decimales con coma, sin ceros de relleno', () => {
    expect(formatPercent(0.125, { maxDecimals: 2 })).toBe('12,5%')
    expect(formatPercent(0.33333, { maxDecimals: 2 })).toBe('33,33%')
    expect(formatPercent(0.4, { maxDecimals: 2 })).toBe('40%')
  })

  it('admite decimales fijos y signo', () => {
    expect(formatPercent(0.0036, { minDecimals: 2 })).toBe('0,36%')
    expect(formatPercent(0.1, { minDecimals: 2, signed: true })).toBe('+10,00%')
    expect(formatPercent(-0.0036, { minDecimals: 2, signed: true })).toBe('−0,36%')
  })
})

describe('formatCompact', () => {
  it('abrevia los ejes de las gráficas con coma decimal', () => {
    expect(plain(formatCompact(1500000))).toBe('1,5 M')
    expect(plain(formatCompact(-1500000))).toBe('−1,5 M')
    expect(formatCompact(250)).toBe('250')
  })
})

describe('copiar un monto ya formateado', () => {
  it('da el número sin separador de miles y con coma decimal', () => {
    expect(toCopyableAmount(formatNumber(6858.59))).toBe('6858,59')
    expect(toCopyableAmount(formatNumber(-6858.59))).toBe('-6858,59')
  })
})
