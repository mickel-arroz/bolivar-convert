'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { isSection, LAST_SECTION_KEY, RESTORING_ATTRIBUTE } from '@/lib/lastSection'

/** Recuerda la sección visitada para volver a ella al abrir la app instalada. */
export function LastSectionTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (!isSection(pathname) || document.documentElement.hasAttribute(RESTORING_ATTRIBUTE)) return
    try {
      localStorage.setItem(LAST_SECTION_KEY, pathname)
    } catch {
      /* sin almacenamiento no hay nada que recordar */
    }
  }, [pathname])

  return null
}
