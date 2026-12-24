'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRates } from '@/hooks/useRates'
import { RATES_METADATA, type RateId } from '@/constants/rates'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { deviceStorage } from '@/lib/deviceStorage'
import { RefreshIcon, CheckIcon, CopyIcon } from '@/components/icons'
import { SectionHeader } from '@/components/SectionHeader'
import { FittedAmount } from '@/components/FittedAmount'
import { evaluateExpression } from '@/lib/mathExpression'
import { toCopyableAmount } from '@/lib/copyAmount'
import { formatMoney, formatNumber, formatRate } from '@/lib/formatNumber'
import { CURRENCIES, type CurrencyId } from '@/constants/currencies'
import { useMathInput, formatPreview } from '@/hooks/useMathInput'

const STORAGE_KEY = 'bolivar_convert_prefs'

const PREFS_VERSION = 2

interface ConvertPrefs {
  amount: string
  currency: CurrencyId
  customRate: string
}

const DEFAULT_PREFS: ConvertPrefs = { amount: '1', currency: 'USD', customRate: '0.00' }

interface RateSource {
  id: RateId
  unit: CurrencyId
  label: string
  rateLabel: string
}

const RATE_SOURCES: RateSource[] = [
  { id: 'bcvUsd', unit: 'USD', label: RATES_METADATA.bcvUsd.shortLabel, rateLabel: 'Tasa Oficial' },
  { id: 'bcvEur', unit: 'EUR', label: RATES_METADATA.bcvEur.shortLabel, rateLabel: 'Tasa Oficial' },
  { id: 'binanceUsdAvg', unit: 'USD', label: 'Binance P2P', rateLabel: 'Mercado P2P' }
]

/** Lo guardado sin versión e idéntico a los valores de fábrica anteriores (1 bolívar) recibe los actuales. */
function parsePrefs(saved: string): ConvertPrefs {
  const { version, ...prefs }: ConvertPrefs & { version?: number } = JSON.parse(saved)
  const isOldDefault =
    version === undefined && prefs.amount === '1' && prefs.currency === 'VES' && prefs.customRate === '0.00'
  return isOldDefault ? DEFAULT_PREFS : prefs
}

export function ConvertForm() {
  const ratesState = useRates({ lastKnown: true })
  const { rates } = ratesState
  
  const [isLoaded, setIsLoaded] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [formData, setFormData] = useState<ConvertPrefs>(DEFAULT_PREFS)

  // Cargar preferencias en el cliente
  useEffect(() => {
    const saved = deviceStorage.get(STORAGE_KEY)
    if (saved) {
      try {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFormData(parsePrefs(saved))
      } catch (e) {
        console.error('Error loading prefs', e)
      }
    }
    setIsLoaded(true)
  }, [])

  // Un paso después de cargar, a la vez que los campos reciben lo guardado.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isLoaded) setIsMounted(true)
  }, [isLoaded])

  // Guardar preferencias
  useEffect(() => {
    if (isMounted) {
      deviceStorage.set(STORAGE_KEY, JSON.stringify({ ...formData, version: PREFS_VERSION }))
    }
  }, [formData, isMounted])

  const results = useMemo<Result[]>(() => {
    const { amount, currency, customRate } = formData
    // El monto puede ser una expresión simple ("1+2", "10*1,5"); se evalúa.
    const numAmount = evaluateExpression(amount) ?? 0

    const convert = (rateStr: string | undefined, unit: CurrencyId) => {
      const rate = parseFloat(rateStr || '0')
      const value = !rate ? 0 : currency === 'VES' ? numAmount / rate : numAmount * rate
      return { value, amount: formatMoney(value, currency === 'VES' ? unit : 'VES') }
    }
    const fromSource = ({ id, unit, label, rateLabel }: RateSource) => ({
      id,
      label,
      icon: RATES_METADATA[id].icon,
      colorClass: RATES_METADATA[id].colorClass,
      rateLabel,
      rate: formatRate(rates[id]),
      ...convert(rates[id], unit)
    })

    return [
      ...RATE_SOURCES.filter(({ unit }) => currency === 'VES' || currency === unit).map(fromSource),
      {
        id: 'custom',
        label: 'Personalizada',
        icon: <RefreshIcon className="size-5 text-primary" />,
        colorClass: 'bg-primary/10',
        rateLabel: 'Tu propia tasa',
        rate: formatRate(customRate, { minDecimals: 2, maxDecimals: 4 }),
        ...convert(customRate, 'USD')
      }
    ]
  }, [formData, rates])
  const longest = Math.max(...results.map(({ amount }) => amount.length))

  // Inputs con soporte de operaciones matemáticas simples ("1+2", "10*1,5").
  const amountInput = useMathInput(
    formData.amount,
    (v) => setFormData(prev => ({ ...prev, amount: v })),
    { maxDecimals: 2 }
  )
  const rateInput = useMathInput(
    formData.customRate,
    (v) => setFormData(prev => ({ ...prev, customRate: v })),
    { maxDecimals: 4 }
  )

  // Lo guardado solo se conoce en el dispositivo: hasta entonces no se muestran valores que cambiarían.
  const hiddenText = !isMounted && 'text-transparent'

  const handleCurrencyChange = (val: CurrencyId) => setFormData(prev => ({ ...prev, currency: val }))

  return (
    <div className="flex flex-col gap-5 max-w-4xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-700">
      <SectionHeader title="Convertir" ratesState={ratesState} />

      {/* Input Section */}
      <Card>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {/* Amount & Currency */}
            <div className="flex flex-col gap-1.5">
              <div className="flex min-h-4 items-center justify-between gap-2">
                <label htmlFor="amount-input" className="text-sm font-semibold text-muted-foreground">Monto a Convertir</label>
                {amountInput.showPreview && (
                  <span className="mr-2 whitespace-nowrap text-xs font-bold tabular-nums text-primary">
                    = {formatPreview(amountInput.evaluated!)}
                  </span>
                )}
              </div>
              <div className="relative group">
                <input
                  {...amountInput.inputProps}
                  readOnly={!isMounted}
                  id="amount-input"
                  className={cn("w-full bg-background border border-input rounded-xl h-14 px-4 lg:pr-44 text-2xl font-bold tabular-nums transition-all focus:outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 group-hover:border-ring", hiddenText)}
                  placeholder="0,00 (admite + - * /)"
                />
                <div className="mt-2 flex p-1 lg:absolute lg:inset-y-1.5 lg:right-1.5 lg:mt-0 bg-secondary rounded-lg">
                  {CURRENCIES.map(({ id }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isMounted && formData.currency === id}
                      onClick={() => handleCurrencyChange(id)}
                      className={cn(
                        "flex-1 min-h-11 px-3 lg:min-h-0 rounded-md text-xs font-bold transition-all",
                        isMounted && formData.currency === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom Rate */}
            <div className="flex flex-col gap-1.5">
              <div className="flex min-h-4 items-center justify-between gap-2">
                <label htmlFor="custom-rate-input" className="text-sm font-semibold text-muted-foreground">Tasa Personalizada (Bs./<span className={cn(!isMounted && 'invisible')}>{formData.currency === 'EUR' ? 'EUR' : 'USD'}</span>)</label>
                {rateInput.showPreview && (
                  <span className="mr-2 whitespace-nowrap text-xs font-bold tabular-nums text-primary">
                    = {formatPreview(rateInput.evaluated!, 4)}
                  </span>
                )}
              </div>
              <div className="relative group">
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary transition-colors">
                  <RefreshIcon className="size-5" />
                </div>
                <input
                  {...rateInput.inputProps}
                  readOnly={!isMounted}
                  id="custom-rate-input"
                  className={cn("w-full bg-background border border-input rounded-xl h-14 pl-12 pr-4 text-2xl font-bold tabular-nums transition-all focus:outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 group-hover:border-ring", hiddenText)}
                  placeholder="0,00"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div
        className={cn(
          'grid gap-3 md:gap-6',
          results.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2',
          !isMounted && 'invisible'
        )}
      >
        {results.map((result) => (
          <ResultCard key={result.id} {...result} chars={longest} />
        ))}
      </div>
    </div>
  )
}

interface Result {
  id: RateId | 'custom'
  label: string
  icon: React.ReactNode
  colorClass: string
  value: number
  amount: string
  rateLabel: string
  rate: string
}

function ResultCard({ label, icon, colorClass, value, amount, rateLabel, rate, chars }: Result & { chars: number }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(toCopyableAmount(formatNumber(value))).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <Card onClick={handleCopy} className="group relative transition-colors hover:bg-muted/50">
      <CardContent className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-1">
        <div className={cn('flex size-9 items-center justify-center rounded-full', colorClass)}>{icon}</div>
        <span className="font-semibold text-muted-foreground">{label}</span>
        <div className="col-span-3 row-start-2">
          <FittedAmount size={1.875} chars={chars}>{amount}</FittedAmount>
        </div>
        <span aria-live="polite" className="col-start-3 row-start-1 flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
          {copied ? (
            <>
              Copiado <CheckIcon className="size-4 animate-in zoom-in duration-300" />
            </>
          ) : (
            <CopyIcon className="size-4 transition-colors group-hover:text-foreground" />
          )}
        </span>
        <p className="col-span-3 text-xs font-medium tabular-nums text-muted-foreground">
          {rateLabel}: <span>{rate}</span>
        </p>
      </CardContent>
      {/* Cubre la tarjeta; su clic lo atiende ella. */}
      <button
        type="button"
        aria-label={`Copiar ${label}: ${amount}`}
        className="absolute inset-0 cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
      />
    </Card>
  )
}
