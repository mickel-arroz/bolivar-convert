import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { LastSectionTracker } from '@/components/LastSectionTracker'
import { restoreLastSectionScript } from '@/lib/lastSection'

const nav = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))

interface OpenOptions {
  installed?: 'no' | 'android' | 'iphone'
}

/** Abre un documento nuevo en `url` y devuelve la sección a la que salta (o null si se queda). */
function openApp(url: string, { installed = 'android' }: OpenOptions = {}) {
  const { pathname, search } = new URL(url, 'https://app.test')
  const replace = vi.fn()
  const fakeWindow = {
    location: { pathname, search, replace },
    navigator: { standalone: installed === 'iphone' },
    matchMedia: (query: string) => ({
      matches: installed === 'android' && query === '(display-mode: standalone)'
    }),
    localStorage,
    sessionStorage,
    document
  }
  new Function('window', restoreLastSectionScript)(fakeWindow)
  const target = (replace.mock.lastCall?.[0] as string | undefined) ?? null
  nav.pathname = pathname
  const app = render(<LastSectionTracker />)
  const visit = (path: string) => {
    nav.pathname = path
    app.rerender(<LastSectionTracker />)
  }
  return { target, visit }
}

const closeApp = () => {
  sessionStorage.clear()
  document.documentElement.removeAttribute('data-restoring-section')
}
const lastSection = () => localStorage.getItem('lastVisitedPath')

describe('última sección', () => {
  beforeEach(() => {
    localStorage.clear()
    closeApp()
  })

  it.each(['android', 'iphone'] as const)('la app instalada (%s) vuelve a ella al abrirla', (installed) => {
    localStorage.setItem('lastVisitedPath', '/billetera')
    expect(openApp('/', { installed }).target).toBe('/billetera')
    expect(lastSection()).toBe('/billetera')
  })

  it('en el navegador la dirección de inicio muestra Tasas', () => {
    localStorage.setItem('lastVisitedPath', '/billetera')
    expect(openApp('/', { installed: 'no' }).target).toBeNull()
  })

  it.each(['/convertir', '/billetera?nuevo=gasto', '/?origen=enlace', '/login'])(
    'la app instalada respeta la dirección concreta %s',
    (url) => {
      localStorage.setItem('lastVisitedPath', '/historial')
      expect(openApp(url).target).toBeNull()
    }
  )

  it('solo se restaura en la primera carga', () => {
    openApp('/convertir')
    expect(openApp('/').target).toBeNull()

    localStorage.setItem('lastVisitedPath', '/historial')
    closeApp()
    expect(openApp('/').target).toBe('/historial')
  })

  it('sin sesión, desde el inicio de sesión se puede ir a Tasas', () => {
    localStorage.setItem('lastVisitedPath', '/billetera')
    expect(openApp('/').target).toBe('/billetera')

    document.documentElement.removeAttribute('data-restoring-section')
    const { visit } = openApp('/login?redirect=%2Fbilletera')
    expect(lastSection()).toBe('/billetera')
    visit('/')
    expect(lastSection()).toBe('/')
  })

  it('las rutas de inicio de sesión y las inexistentes no se recuerdan', () => {
    const { visit } = openApp('/convertir')
    for (const path of ['/login', '/register', '/no-existe']) visit(path)
    expect(lastSection()).toBe('/convertir')
  })

  it.each(['/preview-concluir', '/login', '//otro.test'])('ignora %s si estaba guardada', (saved) => {
    localStorage.setItem('lastVisitedPath', saved)
    expect(openApp('/').target).toBeNull()
  })
})
