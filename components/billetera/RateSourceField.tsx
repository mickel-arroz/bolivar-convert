import type { RateId } from '@/constants/rates'
import type { TransferRateSource } from '@/hooks/useWallet'
import { useMathInput } from '@/hooks/useMathInput'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { AmountPreview, Field } from './fields'
import { formatNumber } from './format'

interface RateSourceFieldProps {
  options: { source: RateId; label: string; value: number }[]
  source: TransferRateSource
  onSourceChange: (source: TransferRateSource) => void
  customRate: string
  onCustomRateChange: (rate: string) => void
  /** Qué expresa la tasa personalizada: «Bs. por $». */
  customRateLabel: string
}

/** Fuente de tasa de una conversión: las de la app que apliquen, o una personalizada. */
export function RateSourceField({
  options,
  source,
  onSourceChange,
  customRate,
  onCustomRateChange,
  customRateLabel,
}: RateSourceFieldProps) {
  const { inputProps, showPreview, evaluated } = useMathInput(customRate, onCustomRateChange, { maxDecimals: 4 })
  const choices: { id: TransferRateSource; text: string }[] = [
    ...options.map((o) => ({
      id: o.source,
      text: `${o.label} ${o.value > 0 ? formatNumber(o.value) : '—'}`,
    })),
    { id: 'custom', text: 'Personalizada' },
  ]
  return (
    <Field
      group
      label="Tasa de cambio"
      preview={
        source === 'custom' && showPreview ? <AmountPreview value={evaluated!} maxDecimals={4} /> : undefined
      }
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {choices.map(({ id, text }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSourceChange(id)}
              aria-pressed={source === id}
              className={cn(
                'max-md:min-h-11 pointer-coarse:min-h-11 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all',
                source === id
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border/60 text-muted-foreground hover:text-foreground'
              )}
            >
              {text}
            </button>
          ))}
        </div>
        {source === 'custom' && (
          <Input {...inputProps} aria-label={customRateLabel} placeholder={customRateLabel} />
        )}
      </div>
    </Field>
  )
}
