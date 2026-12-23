import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, it, expect, vi, type Mock } from 'vitest'
import { MONTH_CLOSE_DRAFT_KEY } from '@/lib/wallet/monthCloseDraft'
import { ConcludeMonthDialog } from '@/components/billetera/ConcludeMonthDialog'
import { DEFAULT_CATEGORIES } from '@/constants/walletCategories'
import type { Account, Budget, BudgetStatusRow, Goal, WalletApi } from '@/hooks/useWallet'
import type { Rates } from '@/constants/rates'

const RATES: Rates = { bcvUsd: '40', bcvEur: '45', binanceUsdAvg: '42', lastUpdate: '' }

const onOpenChange = vi.fn()
beforeEach(() => localStorage.clear())

// jsdom no implementa el desplazamiento.
Element.prototype.scrollIntoView = vi.fn()

const row = (categoryId: string, name: string, effectiveLimit: number, actual: number): BudgetStatusRow =>
  ({
    budget: { id: categoryId, templateId: 'tpl_default', categoryId, month: '2026-09', limit: '0', currency: 'VES' } as Budget,
    categoryName: name,
    categoryIcon: 'food',
    actual,
    limit: effectiveLimit,
    carryover: 0,
    effectiveLimit,
    ratio: 0,
    isOver: false,
  }) as BudgetStatusRow

const cuenta = (id: string, name: string): Account => ({
  id,
  name,
  currency: 'VES',
  openingBalance: '0',
  icon: 'wallet',
  createdAt: '',
})

function renderDialog(
  rows: BudgetStatusRow[],
  { goals = [], available = {} }: { goals?: Goal[]; available?: Record<string, number> } = {}
) {
  const concludeBudgetMonth = vi.fn(() => true)
  onOpenChange.mockClear()
  const wallet = {
    state: {
      categories: DEFAULT_CATEGORIES,
      goals,
      accounts: Object.keys(available).map((name) => cuenta(name, name)),
      budgets: rows.map((r) => r.budget),
      activeBudgetTemplateId: 'tpl_default',
    },
    accountFunds: Object.entries(available).map(([accountId, a]) => ({ accountId, available: a })),
    budgetStatusForMonth: () => rows,
    concludeBudgetMonth,
  } as unknown as WalletApi
  render(
    <ConcludeMonthDialog
      open
      onOpenChange={onOpenChange}
      wallet={wallet}
      rates={RATES}
      fromMonth="2026-09"
      toMonth="2026-10"
    />
  )
  return concludeBudgetMonth as unknown as Mock
}

const tramo = (name: string, n: number) => screen.getByLabelText(`Destino ${n} de ${name}`)
const editar = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Cambiar reparto de ${name}` }))
const concluir = () => screen.getByRole('button', { name: 'Concluir mes' })
const noDejaConcluir = () => {
  expect(screen.queryByRole('button', { name: 'Concluir mes' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Revisar 1 categoría/ })).toBeInTheDocument()
}

/** Elige un destino del selector n-ésimo; el Select de base-ui elige con eventos de puntero. */
async function elegirDestino(n: number, name: RegExp) {
  fireEvent.click(screen.getAllByRole('combobox')[n])
  const option = await screen.findByRole('option', { name })
  fireEvent.pointerDown(option, { pointerType: 'mouse' })
  fireEvent.pointerUp(option, { pointerType: 'mouse' })
  fireEvent.mouseUp(option)
  fireEvent.click(option)
}

describe('ConcludeMonthDialog — reparto del cierre', () => {
  it('por defecto muestra el arrastre sin editor y agrupa las categorías en cero', () => {
    renderDialog([row('cat_food', 'Comida', 100, 10), row('cat_transport', 'Transporte', 50, 50)])

    expect(screen.getByText(/Pasar a/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Destino 1 de Comida')).not.toBeInTheDocument()
    expect(screen.getByText('Transporte')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar reparto de Transporte' })).not.toBeInTheDocument()
    expect(concluir()).toBeEnabled()
  })

  it('el déficit arrastrado se descuenta del estimado del mes nuevo', () => {
    renderDialog([row('cat_transport', 'Transporte', 50, 80)])
    editar('Transporte')

    expect(screen.getByText('Disponible').nextElementSibling).toHaveTextContent('Bs. 20,00')
    expect(screen.getByText('Deuda propia').nextElementSibling).toHaveTextContent('−Bs. 30,00')
  })

  it('sin tocar nada arrastra todo el sobrante a la misma categoría', () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    expect(tramo('Comida', 1)).toHaveValue('100')
    fireEvent.click(concluir())

    expect(conclude).toHaveBeenCalledWith('2026-09', '2026-10', [
      { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_food' }, amount: 90 },
    ])
  })

  it('un reparto incompleto avisa cuánto falta y no deja concluir', () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })

    expect(screen.getByRole('status')).toHaveTextContent(/^Faltan Bs. 36,00$/)
    noDejaConcluir()
  })

  it('un tramo nuevo arranca con lo que falta asignar y se reparte por porcentaje', () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))

    expect(tramo('Comida', 2)).toHaveValue('40')
    expect(concluir()).toBeEnabled()
    fireEvent.click(concluir())

    const allocations = conclude.mock.calls[0][2]
    expect(allocations.map((a: { amount: number }) => a.amount)).toEqual([54, 36])
  })

  it('en modo monto los tramos se escriben en la moneda del presupuesto', () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    fireEvent.click(screen.getByRole('button', { name: 'Monto' }))
    expect(tramo('Comida', 1)).toHaveValue('90')

    fireEvent.change(tramo('Comida', 1), { target: { value: '50' } })
    expect(screen.getByRole('status')).toHaveTextContent(/^Faltan Bs. 40,00$/)

    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    fireEvent.click(concluir())
    expect(conclude.mock.calls[0][2].map((a: { amount: number }) => a.amount)).toEqual([50, 40])
  })

  it('un déficit se reparte con signo negativo', () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 50, 80)])

    fireEvent.click(concluir())

    expect(conclude.mock.calls[0][2][0].amount).toBe(-30)
  })

  it('cambiar de % a monto mantiene el reparto cuadrado', () => {
    renderDialog([row('cat_food', 'Comida', 10, 0)])
    editar('Comida')

    fireEvent.change(tramo('Comida', 1), { target: { value: '33.33' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    fireEvent.change(tramo('Comida', 2), { target: { value: '33.33' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    expect(concluir()).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Monto' }))

    expect(tramo('Comida', 3)).toHaveValue('3,34')
    expect(concluir()).toBeEnabled()
  })

  it('lo escrito en un tramo no se reescribe hasta salir, y salir no cambia el reparto', () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 10, 0)])
    editar('Comida')
    fireEvent.click(screen.getByRole('button', { name: 'Monto' }))

    fireEvent.change(tramo('Comida', 1), { target: { value: '3.3' } })
    expect(tramo('Comida', 1)).toHaveValue('3.3')
    fireEvent.blur(tramo('Comida', 1))
    expect(tramo('Comida', 1)).toHaveValue('3,3')

    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    expect(tramo('Comida', 2)).toHaveValue('6,7')
    fireEvent.click(concluir())
    expect(conclude.mock.calls[0][2].map((a: { amount: number }) => a.amount)).toEqual([3.3, 6.7])
  })

  it('un tramo agregado con todo repartido nace vacío y pide una cantidad', () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))

    expect(tramo('Comida', 2)).toHaveValue('')
    expect(screen.getByText('Escribe una cantidad en cada destino.')).toBeInTheDocument()
    noDejaConcluir()
  })

  it('lo editado no se pierde si las filas se recalculan con el diálogo abierto', () => {
    const rows = [row('cat_food', 'Comida', 100, 10)]
    const wallet = {
      state: { categories: DEFAULT_CATEGORIES, goals: [], accounts: [], budgets: [], activeBudgetTemplateId: 'tpl_default' },
      accountFunds: [],
      budgetStatusForMonth: () => rows.map((r) => ({ ...r })),
      concludeBudgetMonth: vi.fn(),
    } as unknown as WalletApi
    const props = { open: true, onOpenChange: vi.fn(), fromMonth: '2026-09', toMonth: '2026-10' }
    const { rerender } = render(<ConcludeMonthDialog {...props} wallet={wallet} rates={RATES} />)
    editar('Comida')

    fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })
    rerender(<ConcludeMonthDialog {...props} wallet={{ ...wallet }} rates={{ ...RATES }} />)

    expect(tramo('Comida', 1)).toHaveValue('60')
  })

  it('pasar sobrante a una categoría con deuda muestra en vivo cuánto le queda', async () => {
    renderDialog([row('cat_food', 'Comida', 100, 10), row('cat_transport', 'Transporte', 50, 80)])

    editar('Comida')
    fireEvent.click(screen.getByRole('button', { name: 'Monto' }))
    fireEvent.change(tramo('Comida', 1), { target: { value: '70' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))

    await elegirDestino(1, /Transporte/)

    expect(screen.getByText(/Transporte pasa de/)).toHaveTextContent('de Bs. 20,00 a Bs. 40,00 disponibles')

    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    editar('Transporte')

    expect(screen.queryByLabelText('Destino 1 de Comida')).not.toBeInTheDocument()
    expect(screen.getByText('De Comida').nextElementSibling).toHaveTextContent('+Bs. 20,00')
    expect(screen.getByText('Disponible').nextElementSibling).toHaveTextContent('Bs. 40,00')
  })

  it('concluye con lo editado aunque no se haya pulsado «Listo»', async () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 100, 10), row('cat_transport', 'Transporte', 50, 80)])

    editar('Comida')
    fireEvent.click(screen.getByRole('button', { name: 'Monto' }))
    fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    await elegirDestino(1, /Transporte/)

    expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument()
    fireEvent.click(concluir())

    expect(conclude).toHaveBeenCalledWith('2026-09', '2026-10', [
      { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_food' }, amount: 60 },
      { fromCategoryId: 'cat_food', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: 30 },
      { fromCategoryId: 'cat_transport', destination: { kind: 'category', categoryId: 'cat_transport' }, amount: -30 },
    ])
  })

  it('quitar un tramo vuelve a dejar el reparto incompleto', () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)])
    editar('Comida')

    fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar destino a Comida' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar destino 2 de Comida' }))

    noDejaConcluir()
  })

  const viaje = { id: 'g1', name: 'Viaje', currency: 'VES', createdAt: '' } as Goal

  it('hacia un plan, una única cuenta se elige sola y el pie dice cuánto le queda', async () => {
    const conclude = renderDialog([row('cat_food', 'Comida', 100, 10)], { goals: [viaje], available: { Banco: 200 } })
    editar('Comida')
    await elegirDestino(0, /Viaje/)

    expect(screen.getByTestId('close-debits')).toHaveTextContent('Banco aparta Bs. 90,00 y le quedan Bs. 110,00')
    fireEvent.click(concluir())
    expect(conclude).toHaveBeenCalledWith('2026-09', '2026-10', [
      { fromCategoryId: 'cat_food', destination: { kind: 'goal', goalId: 'g1', accountId: 'Banco' }, amount: 90 },
    ])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('con varias cuentas pide elegir una', async () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)], { goals: [viaje], available: { Banco: 200, Efectivo: 5 } })
    editar('Comida')
    await elegirDestino(0, /Viaje/)
    expect(screen.getByText('Elige de qué cuenta sale el dinero del plan.')).toBeInTheDocument()
    noDejaConcluir()

    await elegirDestino(1, /Banco/)
    expect(concluir()).toBeEnabled()
  })

  it('no deja apartar más de lo Disponible y «Revisar» abre la fila', async () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)], { goals: [viaje], available: { Banco: 40 } })
    editar('Comida')
    await elegirDestino(0, /Viaje/)
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))

    expect(screen.getByText(/tiene Bs. 40,00 disponibles y este cierre le saca Bs. 90,00/)).toBeInTheDocument()
    noDejaConcluir()
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 1 categoría' }))
    expect(tramo('Comida', 1)).toBeInTheDocument()
  })

  it('sin cuentas en la moneda no ofrece planes', async () => {
    renderDialog([row('cat_food', 'Comida', 100, 10)], { goals: [viaje] })
    editar('Comida')
    fireEvent.click(screen.getAllByRole('combobox')[0])
    expect(await screen.findByRole('option', { name: 'Descartar' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Viaje/ })).not.toBeInTheDocument()
  })

  describe('reparto a medias', () => {
    const comida = () => [row('cat_food', 'Comida', 100, 10)]
    const editado = () => {
      editar('Comida')
      fireEvent.change(tramo('Comida', 1), { target: { value: '60' } })
    }

    it('cerrar no pregunta y al volver a abrir sigue como estaba', () => {
      renderDialog(comida())
      editado()
      fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!)
      expect(onOpenChange).toHaveBeenCalledWith(false)
      cleanup()

      renderDialog(comida())
      editar('Comida')
      expect(tramo('Comida', 1)).toHaveValue('60')
    })

    it('«Restablecer» solo aparece con cambios y vuelve al reparto por defecto', () => {
      renderDialog(comida())
      expect(screen.queryByRole('button', { name: 'Restablecer' })).not.toBeInTheDocument()
      editado()
      fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }))

      expect(screen.queryByRole('button', { name: 'Restablecer' })).not.toBeInTheDocument()
      expect(concluir()).toBeEnabled()
      expect(localStorage.getItem(MONTH_CLOSE_DRAFT_KEY)).toBeNull()
    })

    it('concluir borra lo guardado', async () => {
      renderDialog(comida())
      editar('Comida')
      await elegirDestino(0, /Descartar/)
      expect(localStorage.getItem(MONTH_CLOSE_DRAFT_KEY)).not.toBeNull()
      fireEvent.click(concluir())
      expect(localStorage.getItem(MONTH_CLOSE_DRAFT_KEY)).toBeNull()
    })

    it('ignora lo guardado de otro mes o hacia un plan que ya no existe', () => {
      const plans = { cat_food: { mode: 'percent', tramos: [{ dest: 'goal:borrado', value: '100', accountId: 'x' }] } }
      for (const month of ['2026-08', '2026-09']) {
        localStorage.setItem(MONTH_CLOSE_DRAFT_KEY, JSON.stringify({ month, templateId: 'tpl_default', plans }))
        renderDialog(comida())
        expect(screen.getByText(/Pasar a/)).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Restablecer' })).not.toBeInTheDocument()
        cleanup()
      }
    })
  })
})
