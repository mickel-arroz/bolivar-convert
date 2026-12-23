import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { ConvertForm } from '@/components/convertir/ConvertForm'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useRates } from '@/hooks/useRates'

vi.mock('@/hooks/useRates')

const PREFS_KEY = 'bolivar_convert_prefs'

const mockRates = {
  bcvUsd: '36.50',
  bcvEur: '39.20',
  binanceUsdAvg: '38.10',
  lastUpdate: '2026-06-11T12:00:00Z'
}

const amountInput = () => screen.getByLabelText(/Monto a Convertir/i) as HTMLInputElement
const rateInput = () => screen.getByLabelText(/Tasa Personalizada/i) as HTMLInputElement
const currencyButton = (currency: string) => screen.getByRole('button', { name: currency })
const choose = (currency: string) => fireEvent.click(currencyButton(currency))
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })
const results = () =>
  screen.getAllByText(/^(Dólar BCV|Euro BCV|Binance P2P|Personalizada)$/).map((label) => [
    label.textContent,
    label.nextElementSibling?.firstElementChild?.textContent?.replace(/\u00a0/g, ' ')
  ])
const reload = () => {
  cleanup()
  render(<ConvertForm />)
}

describe('ConvertForm Component', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.mocked(useRates).mockReturnValue({
      rates: mockRates,
      previousRates: mockRates,
      loading: false,
      isStale: false,
      isOffline: false,
      error: false,
      lastKnownDay: null,
      fetchRates: vi.fn(),
      formatLastUpdate: (d: string) => d
    })
  })

  it('con bolívares muestra el resultado en todas las tasas', () => {
    render(<ConvertForm />)
    choose('VES')
    type(amountInput(), '1000')
    type(rateInput(), '40')

    expect(results()).toEqual([
      ['Dólar BCV', '$ 27,40'],
      ['Euro BCV', '€ 25,51'],
      ['Binance P2P', '$ 26,25'],
      ['Personalizada', '$ 25,00']
    ])
  })

  it('con USD muestra solo las tasas del dólar y la personalizada', () => {
    render(<ConvertForm />)
    choose('USD')
    type(amountInput(), '10')
    type(rateInput(), '40')

    expect(results()).toEqual([
      ['Dólar BCV', 'Bs. 365,00'],
      ['Binance P2P', 'Bs. 381,00'],
      ['Personalizada', 'Bs. 400,00']
    ])
  })

  it('con EUR muestra solo la tasa del euro y la personalizada', () => {
    render(<ConvertForm />)
    choose('EUR')
    type(amountInput(), '10')
    type(rateInput(), '45')

    expect(results()).toEqual([
      ['Euro BCV', 'Bs. 392,00'],
      ['Personalizada', 'Bs. 450,00']
    ])
  })

  it('la tasa personalizada dice por cuál moneda es', () => {
    render(<ConvertForm />)
    choose('EUR')
    expect(screen.getByLabelText('Tasa Personalizada (Bs./EUR)')).toBeInTheDocument()
    choose('USD')
    expect(screen.getByLabelText('Tasa Personalizada (Bs./USD)')).toBeInTheDocument()
    choose('VES')
    expect(screen.getByLabelText('Tasa Personalizada (Bs./USD)')).toBeInTheDocument()
  })

  describe('preferencias', () => {
    const save = (prefs: object) => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
    const shown = () => ({
      amount: amountInput().value,
      currency: ['VES', 'USD', 'EUR'].find((c) => currencyButton(c).getAttribute('aria-pressed') === 'true'),
      customRate: rateInput().value
    })

    it('sin nada guardado arranca en 1 USD', () => {
      render(<ConvertForm />)

      expect(shown()).toEqual({ amount: '1', currency: 'USD', customRate: '0,00' })
      expect(results()[0]).toEqual(['Dólar BCV', 'Bs. 36,50'])
    })

    it('los valores antiguos de fábrica pasan a 1 USD', () => {
      save({ amount: '1', currency: 'VES', customRate: '0.00' })
      render(<ConvertForm />)

      expect(shown()).toEqual({ amount: '1', currency: 'USD', customRate: '0,00' })
    })

    it.each([
      ['otro monto', { amount: '2', currency: 'VES', customRate: '0.00' }, '2', '0,00'],
      ['otra tasa', { amount: '1', currency: 'VES', customRate: '40.5' }, '1', '40,5'],
      ['otra moneda', { amount: '1', currency: 'USD', customRate: '0.00' }, '1', '0,00'],
      ['monto vacío', { amount: '', currency: 'VES', customRate: '0.00' }, '', '0,00']
    ])('conserva una preferencia guardada con %s', (_, prefs, amount, customRate) => {
      save(prefs)
      render(<ConvertForm />)

      expect(shown()).toEqual({ amount, currency: prefs.currency, customRate })
    })

    it('quien después elige 1 bolívar lo conserva al recargar', () => {
      save({ amount: '1', currency: 'VES', customRate: '0.00' })
      render(<ConvertForm />)
      choose('VES')
      reload()
      expect(shown()).toEqual({ amount: '1', currency: 'VES', customRate: '0,00' })

      reload()
      expect(shown().currency).toBe('VES')
    })

    it('conserva los euros al recargar', () => {
      render(<ConvertForm />)
      choose('EUR')
      reload()

      expect(shown().currency).toBe('EUR')
    })
  })
})
