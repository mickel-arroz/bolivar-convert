import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { GoalFormDialog } from '@/components/billetera/GoalFormDialog'
import {
  ACCOUNT_ICON_KEYS,
  CATEGORY_ICON_KEYS,
  PLAN_ICON_KEYS,
  TEMPLATE_ICON_KEYS,
  iconName,
} from '@/constants/walletCategories'
import type { WalletApi } from '@/hooks/useWallet'

describe('Campos de la billetera — etiquetas', () => {
  it('enlazan campos de texto, áreas de texto y grupos de botones', () => {
    const addGoal = vi.fn()
    const wallet = { state: { goals: [], goalContributions: [] }, addGoal } as unknown as WalletApi
    render(<GoalFormDialog open onOpenChange={vi.fn()} wallet={wallet} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), { target: { value: 'Viaje' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Meta' }), { target: { value: '100' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción' }), {
      target: { value: 'Playa\nMontaña' },
    })
    expect(screen.getByRole('group', { name: 'Moneda' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Icono' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Color' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Crear plan' }))
    expect(addGoal).toHaveBeenCalledWith('Viaje', 'VES', '100', 'piggy', undefined, 'Playa\nMontaña')
  })

  it('nombran en español cada icono y cada color, y dicen cuál está elegido', () => {
    const addGoal = vi.fn()
    const wallet = { state: { goals: [], goalContributions: [] }, addGoal } as unknown as WalletApi
    render(<GoalFormDialog open onOpenChange={vi.fn()} wallet={wallet} />)

    const icons = within(screen.getByRole('group', { name: 'Icono' }))
    expect(icons.getByRole('button', { name: 'Alcancía', pressed: true })).toBeInTheDocument()
    fireEvent.click(icons.getByRole('button', { name: 'Viaje' }))
    expect(icons.getByRole('button', { name: 'Viaje', pressed: true })).toBeInTheDocument()
    expect(icons.getByRole('button', { name: 'Alcancía', pressed: false })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Rojo' }))
    expect(screen.getByRole('button', { name: 'Rojo', pressed: true })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), { target: { value: 'Playa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear plan' }))
    expect(addGoal).toHaveBeenCalledWith('Playa', 'VES', '', 'travel', 'var(--wallet-red)', '')
  })

  it.each([
    ['cuentas', ACCOUNT_ICON_KEYS],
    ['plantillas', TEMPLATE_ICON_KEYS],
    ['planes y listas', PLAN_ICON_KEYS],
    ['categorías', CATEGORY_ICON_KEYS],
  ])('ningún icono de %s se queda sin nombre ni lo repite', (_, keys) => {
    const names = keys.map(iconName)
    expect(names.every(Boolean)).toBe(true)
    expect(new Set(names).size).toBe(keys.length)
  })
})
