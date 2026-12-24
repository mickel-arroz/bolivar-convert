import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthForm } from '@/components/auth/AuthForm'

const { push, auth } = vi.hoisted(() => ({
  push: vi.fn(),
  auth: {
    signInWithPassword: vi.fn(async () => ({ error: null })),
    signInWithOAuth: vi.fn(async () => ({ error: null })),
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams('redirect=%2Fbilletera'),
}))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth }) }))

beforeEach(() => vi.clearAllMocks())

describe('inicio de sesión pedido por «Nuevo gasto»', () => {
  it('con correo se llega a la Billetera', async () => {
    render(<AuthForm mode="login" />)
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'falso@ejemplo.test' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-falsa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/billetera'))
  })

  it('con Google se vuelve a la Billetera', async () => {
    render(<AuthForm mode="login" />)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
    await waitFor(() =>
      expect(auth.signInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            redirectTo: `${window.location.origin}/auth/callback?redirect=%2Fbilletera`,
          }),
        })
      )
    )
  })
})
