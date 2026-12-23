import { AlertIcon, WifiOffIcon } from '@/components/icons'

interface LastKnownRateNoticeProps {
  /** Día de la Última tasa conocida; null si se muestra la actual. */
  day: string | null
  isOffline: boolean
  loading: boolean
}

export function LastKnownRateNotice({ day, isOffline, loading }: LastKnownRateNoticeProps) {
  if (!day) return null

  const Icon = isOffline ? WifiOffIcon : AlertIcon
  const reason = isOffline ? 'Sin conexión' : loading ? 'Actualizando' : 'No se pudo actualizar'

  return (
    <p
      role="status"
      data-offline-rates={isOffline || undefined}
      className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400"
    >
      <Icon className="size-4 shrink-0" />
      <span>{`${reason}, tasa del ${day}`}</span>
    </p>
  )
}
