import { ComponentProps, ReactNode, useId, useState } from 'react'
import { Field as FieldPrimitive } from '@base-ui/react/field'
import { CURRENCIES, CurrencyId } from '@/constants/currencies'
import { Category, TransactionType, CommissionType } from '@/hooks/useWallet'
import {
  WALLET_COLORS,
  WALLET_COLOR_NAMES,
  DEFAULT_ACCOUNT_COLOR,
  isDefaultColor,
} from '@/constants/walletColors'
import { CheckIcon } from '@/components/icons'
import {
  CATEGORY_ICON_KEYS,
  getAccountIcon,
  getCategoryIcon,
  iconName,
  userCategories,
} from '@/constants/walletCategories'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select'
import { useMathInput, formatPreview, toFieldText } from '@/hooks/useMathInput'

const LABEL_CLASS = 'text-xs font-bold text-muted-foreground'

/** Campo con etiqueta superior enlazada a su control, usado en los formularios de la billetera. */
export function Field({
  label,
  children,
  hint,
  preview,
  group,
}: {
  label: string
  children: ReactNode
  hint?: string
  /** Nodo alineado a la derecha, en la misma fila que el label (p. ej. resultado). */
  preview?: ReactNode
  /** El campo no es un único control (botones, cuadrículas…): la etiqueta nombra al grupo. */
  group?: boolean
}) {
  const groupLabelId = useId()
  const className = 'flex flex-col gap-1.5'
  const content = (
    <>
      <div className="flex min-h-4 items-center justify-between gap-2">
        {group ? (
          <span id={groupLabelId} className={LABEL_CLASS}>
            {label}
          </span>
        ) : (
          <FieldPrimitive.Label nativeLabel={false} render={<span />} className={LABEL_CLASS}>
            {label}
          </FieldPrimitive.Label>
        )}
        {preview}
      </div>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </>
  )
  return group ? (
    <div role="group" aria-labelledby={groupLabelId} className={className}>
      {content}
    </div>
  ) : (
    <FieldPrimitive.Root className={className}>{content}</FieldPrimitive.Root>
  )
}

/** Vista previa "= N" del resultado de una expresión, para la fila del label. */
export function AmountPreview({
  value,
  maxDecimals = 2,
}: {
  value: number
  maxDecimals?: number
}) {
  return (
    <span className="mr-2 text-xs font-bold tabular-nums text-primary">
      = {formatPreview(value, maxDecimals)}
    </span>
  )
}

/**
 * Campo de monto/tasa con soporte de operaciones matemáticas simples. El resultado
 * evaluado se muestra alineado a la derecha en la fila del label. El padre recibe
 * siempre un string numérico plano vía `onValueChange`.
 */
export function AmountField({
  label,
  hint,
  value,
  onValueChange,
  maxDecimals = 2,
  placeholder = '0,00',
  autoFocus,
  disabled,
  id,
  className,
}: {
  label: string
  hint?: string
  value: string
  onValueChange: (numeric: string) => void
  maxDecimals?: number
  placeholder?: string
  autoFocus?: boolean
  disabled?: boolean
  id?: string
  className?: string
}) {
  const { inputProps, showPreview, evaluated } = useMathInput(value, onValueChange, { maxDecimals })
  return (
    <Field
      label={label}
      hint={hint}
      preview={showPreview ? <AmountPreview value={evaluated!} maxDecimals={maxDecimals} /> : undefined}
    >
      <Input
        {...inputProps}
        id={id}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        className={className}
      />
    </Field>
  )
}

/**
 * Campo decimal sin operaciones: entrega lo escrito tal cual. El valor se ve con coma,
 * salvo mientras se escribe, que no se reescribe.
 */
export function DecimalInput({
  value,
  onValueChange,
  ...props
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'type' | 'inputMode'> & {
  value: string
  onValueChange: (value: string) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <Input
      {...props}
      inputMode="decimal"
      value={typed === value ? value : toFieldText(value)}
      onChange={(e) => {
        setTyped(e.target.value)
        onValueChange(e.target.value)
      }}
      onBlur={() => setTyped(null)}
    />
  )
}

/** Campo de comisión (costo) opcional con toggle porcentual/fijo y soporte de operaciones matemáticas. */
export function CommissionField({
  label = 'Comisión',
  hint,
  type,
  onTypeChange,
  value,
  onValueChange,
  currencySymbol,
  disabled,
}: {
  label?: string
  hint?: string
  type: CommissionType
  onTypeChange: (type: CommissionType) => void
  value: string
  onValueChange: (numeric: string) => void
  /** Símbolo de la moneda a cobrar en modo fijo (p. ej. 'Bs.'). */
  currencySymbol?: string
  disabled?: boolean
}) {
  const { inputProps, showPreview, evaluated } = useMathInput(value, onValueChange, { maxDecimals: 2 })
  const options: { id: CommissionType; label: string }[] = [
    { id: 'percent', label: '%' },
    { id: 'fixed', label: currencySymbol ?? 'Monto' },
  ]
  return (
    <Field
      label={label}
      hint={hint}
      preview={showPreview ? <AmountPreview value={evaluated!} /> : undefined}
    >
      <div className="flex gap-2">
        <div
          role="group"
          aria-label={`Tipo de ${label.toLowerCase()}`}
          className="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1"
        >
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onTypeChange(o.id)}
              aria-pressed={type === o.id}
              disabled={disabled}
              className={cn(
                'relative touch-target [--touch-inset-x:0px] rounded-md px-3 py-1.5 text-sm font-bold transition-all',
                type === o.id
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <Input
          {...inputProps}
          placeholder={type === 'percent' ? '0' : '0,00'}
          disabled={disabled}
          className="flex-1"
        />
      </div>
    </Field>
  )
}

/** Valor interno del Select para «Sin categoría»: un Select no admite value vacío. */
const NO_CATEGORY = '__none__'

/**
 * Selector de categoría de gasto. Con `allowNone` ofrece «Sin categoría», que el
 * padre recibe como `undefined`. Las categorías de ingreso nunca se listan: un
 * producto se paga, así que su categoría es siempre de gasto.
 */
export function ExpenseCategorySelect({
  categories,
  value,
  onChange,
  allowNone,
}: {
  categories: Category[]
  value: string | undefined
  onChange: (categoryId: string | undefined) => void
  allowNone?: boolean
}) {
  const expense = categories.filter((c) => c.kind === 'expense')
  const options = userCategories(expense, value)
  return (
    <Select
      value={value ?? NO_CATEGORY}
      onValueChange={(v) => onChange(v === NO_CATEGORY ? undefined : (v as string))}
    >
      <SelectTrigger>
        <SelectValue>
          {(val) => {
            const c = expense.find((x) => x.id === val)
            if (!c) return <span className="text-muted-foreground">Sin categoría</span>
            const Icon = getCategoryIcon(c.icon)
            return (
              <span className="flex items-center gap-2">
                <Icon className="size-4" style={c.color ? { color: c.color } : undefined} />
                {c.name}
              </span>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {allowNone && <SelectItem value={NO_CATEGORY}>Sin categoría</SelectItem>}
        {options.map((c) => {
          const Icon = getCategoryIcon(c.icon)
          return (
            <SelectItem key={c.id} value={c.id}>
              <Icon className="size-4" style={c.color ? { color: c.color } : undefined} />
              {c.name}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

/** Selector de moneda (Bs. / $ / €) en formato de grupo de botones. */
export function CurrencyToggle({
  value,
  onChange,
  disabled,
}: {
  value: CurrencyId
  onChange: (currency: CurrencyId) => void
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-1">
      {CURRENCIES.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onChange(c.id)}
          aria-pressed={value === c.id}
          disabled={disabled}
          className={cn(
            'relative touch-target [--touch-inset-x:0px] rounded-md py-1.5 text-sm font-bold transition-all disabled:cursor-not-allowed',
            value === c.id
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {c.symbol}
        </button>
      ))}
    </div>
  )
}

/** Cuadrícula de iconos de cuentas, plantillas, planes y listas. */
export function IconPicker({
  iconKeys,
  value,
  onChange,
}: {
  iconKeys: readonly string[]
  value: string
  onChange: (icon: string) => void
}) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {iconKeys.map((key) => {
        const Icon = getAccountIcon(key)
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-label={iconName(key)}
            aria-pressed={value === key}
            className={cn(
              'relative touch-target flex aspect-square items-center justify-center rounded-lg border transition-all',
              value === key
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border/50 text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="size-5" />
          </button>
        )
      })}
    </div>
  )
}

/** Cuadrícula de iconos de categoría; el elegido se tiñe con `color`. */
export function CategoryIconPicker({
  value,
  onChange,
  color,
}: {
  value: string
  onChange: (icon: string) => void
  color: string | undefined
}) {
  const accent = color ?? DEFAULT_ACCOUNT_COLOR
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {CATEGORY_ICON_KEYS.map((key) => {
        const Icon = getCategoryIcon(key)
        const selected = value === key
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-label={iconName(key)}
            aria-pressed={selected}
            className={cn(
              'relative touch-target flex aspect-square items-center justify-center rounded-xl border transition-all',
              selected
                ? 'border-transparent'
                : 'border-border/50 bg-card text-muted-foreground hover:border-border hover:text-foreground'
            )}
            style={
              selected
                ? {
                    color: accent,
                    backgroundColor: `color-mix(in oklch, ${accent} 18%, transparent)`,
                    boxShadow: `0 0 0 2px color-mix(in oklch, ${accent} 55%, transparent)`,
                  }
                : undefined
            }
          >
            <Icon className="size-5" />
          </button>
        )
      })}
    </div>
  )
}

/**
 * Selector de color en cuadrícula (mismo patrón que la grilla de iconos). Incluye una
 * opción "sin color" (gris por defecto). `value` undefined equivale a gris.
 */
export function ColorPicker({
  value,
  onChange,
}: {
  value: string | undefined
  onChange: (color: string | undefined) => void
}) {
  const isDefault = isDefaultColor(value)
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {/* Sin color (gris) */}
      <button
        type="button"
        onClick={() => onChange(undefined)}
        aria-label="Sin color"
        aria-pressed={isDefault}
        className={cn(
          'relative touch-target flex aspect-square items-center justify-center rounded-lg border transition-all',
          isDefault ? 'border-foreground/60' : 'border-border/50 hover:border-foreground/40'
        )}
        style={{ backgroundColor: `color-mix(in oklch, ${DEFAULT_ACCOUNT_COLOR} 25%, transparent)` }}
      >
        {isDefault && <CheckIcon className="size-4" style={{ color: DEFAULT_ACCOUNT_COLOR }} />}
      </button>
      {WALLET_COLORS.map((color) => {
        const selected = value === color
        return (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            aria-label={WALLET_COLOR_NAMES[color]}
            aria-pressed={selected}
            className={cn(
              'relative touch-target flex aspect-square items-center justify-center rounded-lg border transition-all',
              selected ? 'border-foreground/60' : 'border-transparent hover:border-foreground/40'
            )}
            style={{ backgroundColor: color }}
          >
            {selected && <CheckIcon className="size-4 text-white" />}
          </button>
        )
      })}
    </div>
  )
}

/** Selector de tipo de movimiento (Gasto / Ingreso). */
export function TypeToggle({
  value,
  onChange,
  disabled,
}: {
  value: TransactionType
  onChange: (type: TransactionType) => void
  disabled?: boolean
}) {
  const options = [
    { id: 'expense' as const, label: 'Gasto' },
    { id: 'income' as const, label: 'Ingreso' },
  ]
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          disabled={disabled}
          className={cn(
            'relative touch-target [--touch-inset-x:0px] rounded-md py-1.5 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-60',
            value === o.id
              ? o.id === 'income'
                ? 'bg-green-500/15 text-green-800 shadow-sm dark:text-green-400'
                : 'bg-destructive/10 text-destructive shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
