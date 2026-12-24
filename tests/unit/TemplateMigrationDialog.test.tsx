/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TemplateMigrationDialog } from '@/components/billetera/TemplateMigrationDialog'

const month = '2026-12'
const budget = (templateId: string, categoryId: string, currency = 'USD', carryover = '0') => ({
  id: `${templateId}-${categoryId}`, templateId, categoryId, month, limit: '100', currency, carryover,
})

function open(targetCurrency = 'USD', bcvUsd = '40') {
  const applyBudgetTemplate = vi.fn()
  const state = {
    statsRateSource: 'bcvUsd',
    activeBudgetTemplateId: 'a',
    budgetTemplates: [{ id: 'a', name: 'Normal' }, { id: 'b', name: 'Viaje' }],
    categories: [
      { id: 'food', name: 'Comida', icon: 'food', type: 'expense' },
      { id: 'car', name: 'Transporte', icon: 'car', type: 'expense' },
    ],
    accounts: [{ id: 'acc', currency: 'USD' }],
    budgets: [budget('a', 'food', 'USD', '30'), budget('a', 'car'), budget('b', 'food', targetCurrency)],
    budgetTransfers: [],
    transactions: [
      { id: '1', type: 'expense', accountId: 'acc', categoryId: 'food', amount: '40', date: '2026-12-05' },
      { id: '2', type: 'expense', accountId: 'acc', categoryId: 'car', amount: '15', date: '2026-12-05' },
    ],
  }
  render(
    <TemplateMigrationDialog
      open
      onOpenChange={() => {}}
      wallet={{ state, applyBudgetTemplate } as any}
      rates={{ bcvUsd, bcvEur: '45', binanceUsdAvg: '42', lastUpdate: '' }}
      toTemplateId="b"
      month={month}
    />
  )
  return applyBudgetTemplate
}

describe('TemplateMigrationDialog', () => {
  it('propone mover el extra a la misma categoría y solo pregunta por el gasto sin categoría', () => {
    const apply = open()
    expect(screen.getByText(/«Viaje» no tiene esta categoría/)).toBeInTheDocument()
    expect(screen.getByText('Todo repartido')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar plantilla' }))
    expect(screen.getByText('Transporte (gastado)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(apply).toHaveBeenCalledWith('b', month, [
      { fromCategoryId: 'food', toCategoryId: 'food', extra: 30, spent: 0, currency: 'USD', sourceExtra: 30 },
    ])
  })

  it('cada control del reparto dice a qué destino pertenece', () => {
    open()
    expect(screen.getByRole('combobox', { name: 'Destino 1 de Comida' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Cuánto pasa al destino 1 de Comida' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar destino 1 de Comida' })).toBeInTheDocument()

    const modes = within(screen.getByRole('group', { name: 'Cómo repartir el destino 1 de Comida' }))
    expect(modes.getByRole('button', { name: 'Porcentaje', pressed: true })).toBeInTheDocument()
    fireEvent.click(modes.getByRole('button', { name: 'Monto' }))
    expect(modes.getByRole('button', { name: 'Monto', pressed: true })).toBeInTheDocument()
  })

  it('convierte lo que entra y descuenta el extra en su moneda', () => {
    const apply = open('VES')
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar plantilla' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(apply.mock.calls[0][2][0]).toMatchObject({ extra: 1200, currency: 'VES', sourceExtra: 30 })
  })

  it('sin tasa para convertir no deja aplicar', () => {
    open('VES', '0')
    expect(screen.getByText(/Faltan tasas de cambio/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aplicar plantilla' })).toBeDisabled()
  })
})
