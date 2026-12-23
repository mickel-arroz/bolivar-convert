'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRates } from '@/hooks/useRates'
import { RATES_METADATA } from '@/constants/rates'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { 
  DollarIcon, 
  BinanceIcon, 
  RefreshIcon, 
  EuroIcon,
  CheckIcon,
  CopyIcon
} from '@/components/icons'
import { SectionHeader } from '@/components/SectionHeader'
import { LastKnownRateNotice } from '@/components/LastKnownRateNotice'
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

/** Lo guardado sin versión e idéntico a los valores de fábrica anteriores (1 bolívar) recibe los actuales. */
function parsePrefs(saved: string): ConvertPrefs {
  const { version, ...prefs }: ConvertPrefs & { version?: number } = JSON.parse(saved)
  const isOldDefault =
    version === undefined && prefs.amount === '1' && prefs.currency === 'VES' && prefs.customRate === '0.00'
  return isOldDefault ? DEFAULT_PREFS : prefs
}

export function ConvertForm() {
  const { rates, lastKnownDay, isOffline, loading } = useRates({ lastKnown: true })
  
  const [isLoaded, setIsLoaded] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [formData, setFormData] = useState<ConvertPrefs>(DEFAULT_PREFS)

  // Cargar preferencias en el cliente
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...formData, version: PREFS_VERSION }))
    }
  }, [formData, isMounted])

  const results = useMemo(() => {
    const { amount, currency, customRate } = formData
    // El monto puede ser una expresión simple ("1+2", "10*1,5"); se evalúa.
    const numAmount = evaluateExpression(amount) ?? 0

    const getConverted = (rateStr: string | undefined, forceInverse = false) => {
      const rate = parseFloat(rateStr || '0')
      if (!rate) return 0
      
      if (currency === 'VES' || forceInverse) {
        return numAmount / rate
      } else {
        return numAmount * rate
      }
    }

    return {
      bcvUsd: getConverted(rates.bcvUsd),
      bcvEur: getConverted(rates.bcvEur),
      binance: getConverted(rates.binanceUsdAvg),
      custom: getConverted(customRate)
    }
  }, [formData, rates])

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
  const showsRateOf = (unit: CurrencyId) => formData.currency === 'VES' || formData.currency === unit

  return (
    <div className="flex flex-col gap-8 max-w-4xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-700">
      {/* Header Info */}
      <SectionHeader
        title="Calculadora Dinámica"
        description="Ingresa un monto y obtén su valor convertido instantáneamente en todas las tasas del sistema."
      />

      <LastKnownRateNotice day={lastKnownDay} isOffline={isOffline} loading={loading} />

      {/* Input Section */}
      <Card className="border-border/60 bg-card/50 backdrop-blur-sm overflow-hidden shadow-xl shadow-primary/5 py-0">
        <CardContent className="pt-2 pb-4 px-4 md:pt-3 md:pb-6 md:px-6">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Amount & Currency */}
            <div className="flex flex-col gap-1.5">
              <div className="flex min-h-4 items-center justify-between gap-2">
                <label htmlFor="amount-input" className="text-xs font-black uppercase tracking-widest text-muted-foreground/80">Monto a Convertir</label>
                {amountInput.showPreview && (
                  <span className="mr-2 text-xs font-bold tabular-nums text-primary">
                    = {formatPreview(amountInput.evaluated!)}
                  </span>
                )}
              </div>
              <div className="relative group">
                <input
                  {...amountInput.inputProps}
                  readOnly={!isMounted}
                  id="amount-input"
                  className={cn("w-full bg-background border-2 border-border/50 rounded-xl h-16 px-5 pr-36 sm:pr-44 text-2xl font-bold transition-all focus:outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 group-hover:border-border", hiddenText)}
                  placeholder="0,00 (admite + - * /)"
                />
                <div className="absolute right-2 top-2 bottom-2 flex p-1 bg-secondary/50 rounded-lg border border-border/50">
                  {CURRENCIES.map(({ id }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isMounted && formData.currency === id}
                      onClick={() => handleCurrencyChange(id)}
                      className={cn(
                        "px-2 sm:px-3 rounded-md text-xs font-black transition-all",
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
                <label htmlFor="custom-rate-input" className="text-xs font-black uppercase tracking-widest text-muted-foreground/80">Tasa Personalizada (Bs./<span className={cn(!isMounted && 'invisible')}>{formData.currency === 'EUR' ? 'EUR' : 'USD'}</span>)</label>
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
                  className={cn("w-full bg-background border-2 border-border/50 rounded-xl h-16 pl-12 px-5 text-2xl font-bold transition-all focus:outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 group-hover:border-border", hiddenText)}
                  placeholder="0,00"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results Grid - Max 3 per row, centered flex layout */}
      <div className={cn("flex flex-wrap justify-center gap-4 lg:gap-6", !isMounted && "invisible")}>
        {/* BCV USD */}
        {showsRateOf('USD') && (
          <div className="w-full sm:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.5rem)] max-w-75">
            <ResultCard
              label={RATES_METADATA.bcvUsd.shortLabel}
              value={results.bcvUsd}
              currency={formData.currency === 'VES' ? 'USD' : 'VES'}
              icon={<DollarIcon className="size-5 text-green-600 dark:text-green-400" />}
              subLabel={`Tasa Oficial: ${formatRate(rates.bcvUsd)}`}
              colorClass="bg-green-50/50 dark:bg-green-500/10 border-green-200/60 dark:border-green-500/20"
              textColor="text-green-600 dark:text-green-400"
            />
          </div>
        )}

        {/* BCV EUR */}
        {showsRateOf('EUR') && (
          <div className="w-full sm:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.5rem)] max-w-75">
            <ResultCard
              label={RATES_METADATA.bcvEur.shortLabel}
              value={results.bcvEur}
              currency={formData.currency === 'VES' ? 'EUR' : 'VES'}
              icon={<EuroIcon className="size-5 text-blue-500 dark:text-blue-400" />}
              subLabel={`Tasa Oficial: ${formatRate(rates.bcvEur)}`}
              colorClass="bg-blue-50/50 dark:bg-blue-500/10 border-blue-200/60 dark:border-blue-500/20"
              textColor="text-blue-500 dark:text-blue-400"
            />
          </div>
        )}

        {/* Binance */}
        {showsRateOf('USD') && (
          <div className="w-full sm:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.5rem)] max-w-75">
            <ResultCard
              label="Binance P2P"
              value={results.binance}
              currency={formData.currency === 'VES' ? 'USD' : 'VES'}
              icon={<BinanceIcon className="size-5 text-yellow-600 dark:text-yellow-500" />}
              subLabel={`Mercado P2P: ${formatRate(rates.binanceUsdAvg)}`}
              colorClass="bg-yellow-50/50 dark:bg-yellow-500/10 border-yellow-200/60 dark:border-yellow-500/20"
              textColor="text-yellow-600 dark:text-yellow-500"
            />
          </div>
        )}

        {/* Custom */}
        <div className="w-full sm:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.5rem)] max-w-75">
          <ResultCard
            label="Personalizada"
            value={results.custom}
            currency={formData.currency === 'VES' ? 'USD' : 'VES'}
            icon={<RefreshIcon className="size-5 text-primary" />}
            subLabel={`Tu propia tasa: ${formatRate(formData.customRate, { minDecimals: 2, maxDecimals: 4 })}`}
            colorClass="bg-primary/5 dark:bg-primary/10 border-primary/20"
            textColor="text-primary"
            highlight
          />
        </div>
      </div>
    </div>
  )
}

interface ResultCardProps {
  label: string
  value: number
  currency: CurrencyId
  icon: React.ReactNode
  subLabel: string
  colorClass: string
  textColor: string
  highlight?: boolean
}

function ResultCard({ label, value, currency, icon, subLabel, colorClass, textColor, highlight }: ResultCardProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(toCopyableAmount(formatNumber(value))).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  // Extraer el prefijo (ej: "Tasa Oficial") y el valor (ej: "Bs. 582,69") del subLabel actual
  const [subLabelPrefix, subLabelValue] = subLabel.split(': ')

  return (
    <Card 
      onClick={handleCopy}
      className={cn(
        "border-2 transition-all hover:scale-[1.02] active:scale-[0.98] duration-300 shadow-sm hover:shadow-md w-full cursor-pointer relative group py-0",
        colorClass
      )}
    >
      <CardContent className="pt-3 pb-3 px-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="size-9 rounded-xl bg-background border border-border/50 flex items-center justify-center shadow-xs shrink-0">
            {icon}
          </div>
          
          <div className="flex flex-col items-end text-right">
            <span className="text-[8px] font-black uppercase tracking-widest text-muted-foreground/60 leading-none mb-0.5">
              {subLabelPrefix}
            </span>
            <span className={cn(
              "text-[12px] font-black tracking-tight drop-shadow-xs",
              textColor
            )}>
              {subLabelValue}
            </span>
          </div>
        </div>
        
        <div className="flex flex-col mt-1">
          <span className="text-[10px] font-bold text-muted-foreground/80">{label}</span>
          <div className="flex items-baseline gap-1.5 overflow-hidden">
            <span className={cn(
              "text-2xl font-black tracking-tighter truncate",
              highlight ? "text-primary" : "text-foreground"
            )}>
              {formatMoney(value, currency)}
            </span>
            <span className="text-xs font-black text-muted-foreground/50 shrink-0">{currency}</span>
          </div>
        </div>

        {/* Copy Indicator Icon - Slightly smaller, primary color on hover */}
        <div className="absolute bottom-4 right-4 transition-all">
          {copied ? (
            <div className={cn(
              "flex items-center gap-1.5 text-[9px] font-black uppercase tracking-tighter animate-in fade-in zoom-in duration-300",
              textColor
            )}>
              <span>Copiado</span>
              <CheckIcon className="size-3.5" />
            </div>
          ) : (
            <div className="text-muted-foreground/30 group-hover:text-primary/70 transition-colors duration-300">
              <CopyIcon className="size-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
