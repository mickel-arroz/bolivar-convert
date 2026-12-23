import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RedirectGuard } from '@/components/RedirectGuard'

const nav = vi.hoisted(() => ({ pathname: '/', router: { replace: vi.fn() } }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname, useRouter: () => nav.router }))

const open = (pathname: string) => {
  nav.pathname = pathname
  return render(<RedirectGuard>contenido</RedirectGuard>)
}

describe('RedirectGuard', () => {
  beforeEach(() => {
    localStorage.clear()
    nav.router.replace.mockClear()
  })

  it('al abrir la app vuelve a la última sección visitada', () => {
    localStorage.setItem('lastVisitedPath', '/billetera')
    open('/')
    expect(nav.router.replace).toHaveBeenCalledWith('/billetera')
  })

  it('una dirección inexistente se queda en el 404 y no se recuerda', () => {
    localStorage.setItem('lastVisitedPath', '/billetera')
    const { rerender } = open('/no-existe')
    expect(screen.getByText('contenido')).toBeInTheDocument()
    expect(localStorage.getItem('lastVisitedPath')).toBe('/billetera')

    // Desde el 404 se respeta la sección elegida.
    nav.pathname = '/'
    rerender(<RedirectGuard>contenido</RedirectGuard>)
    expect(nav.router.replace).not.toHaveBeenCalled()
    expect(localStorage.getItem('lastVisitedPath')).toBe('/')
  })

  it('ignora una dirección inexistente que ya estaba guardada', () => {
    localStorage.setItem('lastVisitedPath', '/preview-concluir')
    open('/')
    expect(nav.router.replace).not.toHaveBeenCalled()
    expect(screen.getByText('contenido')).toBeInTheDocument()
  })
})
