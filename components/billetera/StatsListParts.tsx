import type { CSSProperties, ComponentProps, ComponentType, ReactNode } from 'react'
import { WALLET_COLORS, isDefaultColor } from '@/constants/walletColors'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { FittedAmount } from '@/components/FittedAmount'
import { formatPercent } from './format'
import type { TimeRange } from '@/hooks/useWallet'

/** Cómo se nombra cada rango de Estadísticas al final de una frase. */
export const PERIOD_TEXT: Record<TimeRange, string> = {
  '1m': 'en el último mes',
  '6m': 'en los últimos 6 meses',
  '1y': 'en el último año',
  all: 'desde el inicio',
}

/** El color propio de un elemento o, si no tiene, uno de la paleta según su posición. */
export const colorOrPalette = (color: string | undefined, index: number): string =>
  color && !isDefaultColor(color) ? color : WALLET_COLORS[index % WALLET_COLORS.length]

export function ItemIcon({
  icon: Icon,
  color,
}: {
  icon: ComponentType<ComponentProps<'svg'>>
  color: string
}) {
  return (
    <div
      className="flex size-8 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: `color-mix(in oklch, ${color} 18%, transparent)`, color }}
    >
      <Icon className="size-4" />
    </div>
  )
}

/** La lista de una card: altura acotada y scroll propio, para que la card no crezca. */
export function ScrollList({ children }: { children: ReactNode }) {
  return (
    <div
      data-testid="stats-scroll"
      className="-mr-2 flex max-h-72 flex-col divide-y overflow-y-auto pr-2"
    >
      {children}
    </div>
  )
}

/** Barra partida en un tramo por elemento, cada uno del ancho de su parte del total. */
export interface SharePart {
  id: string
  name: string
  share: number
  color: string
}

function SharesBar({ parts }: { parts: SharePart[] }) {
  return (
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted">
      {parts.map((part) => (
        <BarWithTip
          key={part.id}
          label={`${part.name} · ${formatPercent(part.share)}`}
          className="h-full"
          style={{ width: `${part.share * 100}%`, backgroundColor: part.color }}
        />
      ))}
    </div>
  )
}

/** Cabecera de una card de reparto: el total en grande y cómo se parte entre sus elementos. */
export function ShareSummary({
  label,
  amount,
  detail,
  note,
  parts,
}: {
  label: string
  amount: string
  detail: string
  /** Una línea más bajo el detalle (p. ej. lo del periodo). */
  note?: string
  /** Sin valor (p. ej. falta una tasa), no se dibuja la barra. */
  parts?: SharePart[]
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-bold text-muted-foreground">
        {label}
      </span>
      <FittedAmount size={1.5}>{amount}</FittedAmount>
      <span className="text-xs text-muted-foreground">{detail}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
      {parts && <SharesBar parts={parts} />}
    </div>
  )
}

export function ShareRow({
  testId,
  icon,
  color,
  name,
  detail,
  amount,
  share,
}: {
  testId: string
  icon: ComponentType<ComponentProps<'svg'>>
  color: string
  name: string
  detail?: string
  amount: string
  share: number | null
}) {
  return (
    <div data-testid={testId} className="flex items-center gap-3 py-2.5">
      <ItemIcon icon={icon} color={color} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <div className="flex min-w-0 flex-1 basis-24 flex-col">
          <span className="truncate text-sm font-semibold">{name}</span>
          {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
        </div>
        <div className="ml-auto flex flex-col items-end">
          <span className="text-right text-sm font-bold wrap-anywhere tabular-nums">{amount}</span>
          {share !== null && (
            <span className="text-xs text-muted-foreground tabular-nums">{formatPercent(share)}</span>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Una barra o tramo de barra que, al pasar sobre él, dice a qué elemento pertenece y qué
 * porcentaje es. La etiqueta también queda como `aria-label`.
 */
export function BarWithTip({
  label,
  className,
  style,
  children,
}: {
  label: string
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        className={cn('cursor-default', className)}
        style={style}
        render={<div />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="text-xs">{label}</TooltipContent>
    </Tooltip>
  )
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Anillo de progreso con el porcentaje al centro. Se llena hasta el 100%; el texto puede pasarlo. */
export function ProgressRing({ ratio, color }: { ratio: number; color: string }) {
  return (
    <div
      className="relative flex size-24 shrink-0 items-center justify-center rounded-full"
      style={{
        background: `conic-gradient(${color} ${clamp01(ratio) * 360}deg, var(--muted) 0deg)`,
      }}
    >
      <div className="absolute inset-[9px] rounded-full bg-card" />
      <span className="relative text-lg font-black tabular-nums">{formatPercent(ratio)}</span>
    </div>
  )
}
