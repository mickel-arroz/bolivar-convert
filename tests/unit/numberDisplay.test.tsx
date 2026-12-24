import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { ConvertForm } from '@/components/convertir/ConvertForm'
import { Dashboard } from '@/components/Dashboard'
import { BillSplitter } from '@/components/dividir/BillSplitter'
import { HistoryComparativa } from '@/components/historial'
import { MovementRow } from '@/components/billetera/MovementRow'
import { AmountField } from '@/components/billetera/fields'
import { useRates } from '@/hooks/useRates'
import type { Account, Category } from '@/hooks/useWallet'
import type { FeedItem } from '@/lib/wallet/compute'

vi.mock('@/hooks/useRates')

const US_FORMAT = /\d\.\d{1,2}(?!\d)|\d,\d{3}/

function usFormatted(container: HTMLElement): string[] {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const found: string[] = []
  while (walker.nextNode()) found.push(walker.currentNode.textContent ?? '')
  return found.filter((text) => US_FORMAT.test(text))
}

const writeText = vi.fn((text: string) => Promise.resolve(void text))

beforeEach(() => {
  localStorage.clear()
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  vi.mocked(useRates).mockReturnValue({
    rates: { bcvUsd: '1015.76', bcvEur: '1200.50', binanceUsdAvg: '1500.00', lastUpdate: '---' },
    previousRates: { bcvUsd: '1012.11', bcvEur: '1200.50', binanceUsdAvg: '1510.00', lastUpdate: '---' },
    loading: false,
    isStale: false,
    isOffline: false,
    error: false,
    lastKnownDay: null,
    fetchRates: vi.fn(),
    formatLastUpdate: (d: string) => d,
  })
})

const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })

describe('Tasas', () => {
  it('muestra tasas, variación y comparativa en formato venezolano', async () => {
    const { container } = render(<Dashboard />)

    expect(screen.getByText('Bs. 1.015,76')).toBeInTheDocument()
    expect(screen.getByText('0,36%')).toBeInTheDocument()
    expect(await screen.findByText('+47,67%')).toBeInTheDocument()
    expect(container).toHaveTextContent('superior por Bs. 484,24')
    expect(usFormatted(container)).toEqual([])
  })
})

describe('Convertir', () => {
  it('muestra resultados y tasas en formato venezolano', () => {
    const { container } = render(<ConvertForm />)
    fireEvent.click(screen.getByRole('button', { name: 'VES' }))
    type(screen.getByLabelText(/Monto a Convertir/i), '6966700')

    expect(screen.getByText('$ 6.858,61')).toBeInTheDocument()
    expect(screen.getByText('Bs. 1.015,76')).toBeInTheDocument()
    expect(usFormatted(container)).toEqual([])
  })

  it('copia los dólares sin separador de miles y con coma decimal', () => {
    render(<ConvertForm />)
    fireEvent.click(screen.getByRole('button', { name: 'VES' }))
    type(screen.getByLabelText(/Monto a Convertir/i), '6966700')
    fireEvent.click(screen.getByText('$ 6.858,61'))

    expect(writeText).toHaveBeenCalledWith('6858,61')
  })

  it('copia los euros sin separador de miles y con coma decimal', () => {
    render(<ConvertForm />)
    fireEvent.click(screen.getByRole('button', { name: 'VES' }))
    type(screen.getByLabelText(/Monto a Convertir/i), '8233737.30')
    fireEvent.click(screen.getByText('€ 6.858,59'))

    expect(writeText).toHaveBeenCalledWith('6858,59')
  })

  it('cada resultado tiene un botón con nombre que lo copia una sola vez', async () => {
    render(<ConvertForm />)
    fireEvent.click(screen.getByRole('button', { name: 'VES' }))
    type(screen.getByLabelText(/Monto a Convertir/i), '6966700')
    fireEvent.click(screen.getByRole('button', { name: /^Copiar Dólar BCV: \$\s6\.858,61$/ }))

    expect(writeText).toHaveBeenCalledExactlyOnceWith('6858,61')
    expect(await screen.findByText('Copiado')).toBeInTheDocument()
  })

  it('pone el signo menos delante del símbolo', () => {
    render(<ConvertForm />)
    fireEvent.click(screen.getByRole('button', { name: 'VES' }))
    type(screen.getByLabelText(/Monto a Convertir/i), '1-1016.76')

    expect(screen.getByText('−$ 1,00')).toBeInTheDocument()
  })

  it('guarda el monto y la tasa como números planos', () => {
    render(<ConvertForm />)
    type(screen.getByLabelText(/Monto a Convertir/i), '1000,5')
    type(screen.getByLabelText(/Tasa Personalizada/i), '36,1234')

    expect(screen.getByText('Bs. 36,1234')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('bolivar_convert_prefs')!)).toMatchObject({
      amount: '1000.5',
      customRate: '36.1234',
    })
  })
})

describe('Dividir Factura', () => {
  it('muestra y copia los montos con el símbolo separado', () => {
    const { container } = render(<BillSplitter />)
    fireEvent.click(screen.getByText('USD'))
    fireEvent.click(screen.getByText('Partes iguales'))
    type(screen.getByLabelText('Monto total de la cuenta'), '13717.18')
    type(screen.getByLabelText('Número de personas'), '2')

    expect(screen.getByText('$ 6.858,59')).toBeInTheDocument()
    expect(usFormatted(container)).toEqual([])

    fireEvent.click(screen.getAllByRole('button', { name: 'Copiar valor' })[0])
    expect(writeText).toHaveBeenLastCalledWith('6858,59')

    fireEvent.click(screen.getByRole('button', { name: /Copiar resumen/ }))
    expect(writeText.mock.lastCall![0]).toContain('CADA UNO PAGA  : $ 6.858,59')
  })
})

describe('Historial', () => {
  it('la comparativa muestra una bajada con un solo signo menos delante', () => {
    render(
      <HistoryComparativa
        data={[
          { date: '2026-12-22', bcvUsd: 1019.43 },
          { date: '2026-12-23', bcvUsd: 1015.76 },
        ]}
        activeLines={['bcvUsd']}
        availableRateKeys={['bcvUsd']}
        rateMetadata={{}}
        range="7d"
        selectedDate={null}
        onClearSelection={vi.fn()}
      />
    )

    expect(screen.getByText('−0,36%')).toBeInTheDocument()
    expect(screen.getByText('−Bs. 3,67')).toBeInTheDocument()
  })
})

describe('Movimientos', () => {
  const accounts = new Map([['a', { id: 'a', name: 'Zelle', currency: 'USD' } as unknown as Account]])
  const row = (item: unknown, accountById = accounts) =>
    render(
      <MovementRow
        item={item as FeedItem}
        accountById={accountById}
        categoryById={new Map<string, Category>()}
        goalById={new Map()}
        onOpen={vi.fn()}
      />
    )
  const expense = {
    kind: 'tx',
    tx: { id: 't', type: 'expense', accountId: 'a', categoryId: 'c', amount: '1185.5', date: '2026-12-01' },
  }

  it('un gasto lleva el signo menos delante del símbolo', () => {
    row(expense)
    expect(screen.getByText('−$ 1.185,50')).toBeInTheDocument()
  })

  it('sin la cuenta, el monto conserva el formato', () => {
    row(expense, new Map())
    expect(screen.getByText('−1.185,50')).toBeInTheDocument()
  })

  it('un traspaso entre presupuestos negativo no duplica el signo', () => {
    row({
      kind: 'budgetTransfer',
      budgetTransfer: {
        id: 'b',
        fromCategoryId: 'x',
        toCategoryId: 'y',
        currency: 'USD',
        extra: '-185',
        spent: '0',
        date: '2026-12-01',
      },
    })
    expect(screen.getByText('−$ 185,00')).toBeInTheDocument()
  })
})

describe('Campos de monto', () => {
  function Harness({ onValue }: { onValue: (v: string) => void }) {
    const [value, setValue] = useState('')
    return (
      <AmountField
        id="monto"
        label="Monto"
        value={value}
        onValueChange={(v) => {
          setValue(v)
          onValue(v)
        }}
      />
    )
  }

  it.each([
    ['1,5', '1.5'],
    ['1.5', '1.5'],
    ['1000+15,76', '1015.76'],
    ['12*1,16', '13.92'],
  ])('escribir «%s» entrega %s', (typed, expected) => {
    const onValue = vi.fn()
    render(<Harness onValue={onValue} />)
    type(screen.getByPlaceholderText('0,00'), typed)

    expect(onValue).toHaveBeenLastCalledWith(expected)
  })

  it('la vista previa de una operación usa el formato venezolano', () => {
    render(<Harness onValue={vi.fn()} />)
    fireEvent.focus(screen.getByPlaceholderText('0,00'))
    type(screen.getByPlaceholderText('0,00'), '1000+15.76')

    expect(screen.getByText(/1\.015,76/)).toBeInTheDocument()
  })
})
