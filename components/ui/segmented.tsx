import { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  id: T
  label: ReactNode
  /** Nombre accesible, si el texto no basta. */
  name?: string
  /** Clases de la opción elegida, en vez de las habituales. */
  selectedClassName?: string
}

interface SegmentedProps<T extends string | number> {
  value: T
  onChange: (value: T) => void
  options: readonly SegmentedOption<T>[]
  /** Nombra al grupo. Se omite si ya lo nombra el campo que lo contiene. */
  label?: string
  size?: 'default' | 'compact'
  disabled?: boolean
  className?: string
  optionClassName?: string
}

const SIZES = {
  default: { group: 'bg-muted/50 p-1', option: 'relative touch-target [--touch-inset-x:0px] py-1.5 text-sm' },
  compact: {
    group: 'bg-muted/60 p-0.5',
    option:
      'max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11 px-2.5 py-1 text-xs',
  },
}

/** Botones pegados de los que siempre hay uno elegido. La disposición la da `className`. */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  size = 'default',
  disabled,
  className,
  optionClassName,
}: SegmentedProps<T>) {
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      className={cn('gap-1 rounded-lg', SIZES[size].group, className)}
    >
      {options.map(({ id, label: text, name, selectedClassName }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-label={name}
          aria-pressed={value === id}
          disabled={disabled}
          className={cn(
            'rounded-md font-bold transition-all',
            SIZES[size].option,
            optionClassName,
            value === id
              ? (selectedClassName ?? 'bg-background text-foreground shadow-sm')
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
