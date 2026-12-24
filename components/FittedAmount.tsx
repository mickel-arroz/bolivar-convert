import { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** Ancho medio por carácter de un monto en negrita, en `em`, con holgura. */
const DIGIT_WIDTH = 0.6

interface FittedAmountProps extends ComponentProps<'p'> {
  children: string
  /** Tamaño en `rem` cuando el monto cabe. */
  size: number
  /** Caracteres de la cifra más larga de su grupo, para que todas lleven la misma letra. */
  chars?: number
}

/** Un monto en una sola línea: si no cabe en su contenedor, reduce la letra, hasta 12 px, en vez de cortarse. */
export function FittedAmount({
  children,
  size,
  chars = children.length,
  className,
  style,
  ...props
}: FittedAmountProps) {
  return (
    <div className="@container">
      <p
        className={cn('font-black tabular-nums wrap-anywhere', className)}
        style={{
          fontSize: `max(0.75rem, min(${size}rem, ${(100 / (chars * DIGIT_WIDTH)).toFixed(2)}cqi))`,
          lineHeight: 1.3,
          ...style,
        }}
        {...props}
      >
        {children}
      </p>
    </div>
  )
}
