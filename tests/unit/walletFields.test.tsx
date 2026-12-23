import { fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { GoalFormDialog } from '@/components/billetera/GoalFormDialog'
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
})
