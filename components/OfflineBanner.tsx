'use client'

import { WifiOffIcon } from '@/components/icons'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

/**
 * Indicador de conexión. Se oculta al detectar `data-offline-rates`: la sección ya avisa
 * «Sin conexión» junto a la fecha de la Última tasa conocida.
 */
export function OfflineBanner() {
  const isOnline = useOnlineStatus()

  if (isOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-800 dark:text-amber-400 px-4 py-2.5 [main:has([data-offline-rates])_&]:hidden"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-sm font-medium">
        <WifiOffIcon className="w-4 h-4 shrink-0" />
        <span>Modo offline · sin conexión</span>
      </div>
    </div>
  )
}
