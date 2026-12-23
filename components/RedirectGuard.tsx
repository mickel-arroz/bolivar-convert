'use client'

import { useEffect, useState, ReactNode, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Loader } from '@/components/ui/Loader'
import { NAV_ITEMS } from '@/constants/site'

interface RedirectGuardProps {
  children: ReactNode
}

/** Rutas de autenticación: no se restauran ni se guardan como última ruta. */
const AUTH_ROUTES = ['/login', '/register']

/** Secciones que se guardan y restauran: así una dirección inexistente (404) nunca se recuerda. */
const isSection = (path: string) => NAV_ITEMS.some((item) => item.href === path)

export function RedirectGuard({ children }: RedirectGuardProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [isReady, setIsReady] = useState(false)
  const hasCheckedRedirect = useRef(false)
  const isAuthRoute = AUTH_ROUTES.includes(pathname)
  const isKnownSection = isSection(pathname)

  // Solo decidir si redirigir en el primer montaje o cuando cambie la ruta ANTES de estar listos
  useEffect(() => {
    if (hasCheckedRedirect.current || isAuthRoute) {
      // En rutas de auth no restauramos la última ruta (evita rebotes con el
      // middleware cuando el usuario aún no ha iniciado sesión).
      setIsReady(true)
      return
    }

    if (!isKnownSection) {
      // En un 404 se muestra el aviso, y lo que el usuario elija desde ahí se respeta.
      hasCheckedRedirect.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsReady(true)
      return
    }

    const savedPath = localStorage.getItem('lastVisitedPath')

    // Si hay una ruta guardada y es diferente a la actual, forzamos la restauración de sesión
    if (savedPath && savedPath !== pathname && isSection(savedPath)) {
      hasCheckedRedirect.current = true
      router.replace(savedPath)
    } else {
      hasCheckedRedirect.current = true
      setIsReady(true)
    }
  }, [pathname, router, isAuthRoute, isKnownSection])

  // Guardar la ruta actual cada vez que cambie, siempre que estemos listos
  useEffect(() => {
    if (isReady && isKnownSection) {
      localStorage.setItem('lastVisitedPath', pathname)
    }
  }, [pathname, isReady, isKnownSection])

  if (!isReady) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background z-50">
        <Loader size="lg" />
      </div>
    )
  }

  return <>{children}</>
}
