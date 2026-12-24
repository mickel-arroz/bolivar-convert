'use client'

import { useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { takeNewExpenseRequest } from '@/lib/newExpenseShortcut'

interface NewExpenseShortcutProps {
  ready: boolean
  hasAccounts: boolean
  onRequest: () => void
}

/**
 * Atiende el acceso directo «Nuevo gasto» una sola vez, al abrir la app o si llega con la
 * Billetera ya abierta. Va dentro de `Suspense`: así `useSearchParams` no deja la página sin
 * HTML inicial y el router ya está listo cuando cambia la dirección.
 */
export function NewExpenseShortcut({ ready, hasAccounts, onRequest }: NewExpenseShortcutProps) {
  const searchParams = useSearchParams()
  const pending = useRef(false)

  useEffect(() => {
    if (takeNewExpenseRequest()) pending.current = true
    if (!ready || !pending.current) return
    pending.current = false
    if (hasAccounts) onRequest()
  }, [searchParams, ready, hasAccounts, onRequest])

  return null
}
