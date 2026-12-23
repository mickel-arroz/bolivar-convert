'use client'

import { useState, useEffect, useCallback } from 'react'
import { Rates } from '@/constants/rates'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { formatRateDay, readLastKnownRates, saveLastKnownRates, type RatesResponse } from '@/lib/lastKnownRates'

/** Formatea un valor numérico (o string) a 2 decimales; '---' si no es válido. */
function fmt(v: unknown): string {
  if (v == null) return '---'
  const n = parseFloat(String(v))
  return isNaN(n) ? '---' : n.toFixed(2)
}

/**
 * Tasas actuales desde nuestro endpoint interno `/api/rates` (que a su vez lee el
 * historial unificado en Redis). Expone también `previousRates` (registro anterior)
 * para calcular la variación % sin bajar todo el historial.
 *
 * Con `lastKnown`, sin conexión o si falla la petición devuelve la Última tasa conocida
 * y su día en `lastKnownDay`, que hay que mostrar. La billetera no debe activarlo.
 */
export function useRates({ lastKnown = false }: { lastKnown?: boolean } = {}) {
  const [rates, setRates] = useState<Rates>({ lastUpdate: '---' })
  const [previousRates, setPreviousRates] = useState<Rates>({ lastUpdate: '---' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const isOnline = useOnlineStatus()

  const applyRates = useCallback((data: RatesResponse) => {
    setRates({
      bcvUsd: fmt(data.bcvUsd),
      bcvEur: fmt(data.bcvEur),
      binanceUsdAvg: fmt(data.binanceUsdAvg),
      lastUpdate: data.lastUpdate || '---',
    })

    const prev = data.previous ?? {}
    setPreviousRates({
      bcvUsd: fmt(prev.bcvUsd),
      bcvEur: fmt(prev.bcvEur),
      binanceUsdAvg: fmt(prev.binanceUsdAvg),
      lastUpdate: '---',
    })
  }, [])

  const applyLastKnown = useCallback(() => {
    if (!lastKnown) return
    setOutdated(true)
    const saved = readLastKnownRates()
    if (saved) applyRates(saved)
  }, [lastKnown, applyRates])

  const fetchRates = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const response = await fetch('/api/rates')
      if (!response.ok) throw new Error('Failed to fetch')
      const data: RatesResponse = await response.json()

      applyRates(data)
      setOutdated(false)
      saveLastKnownRates(data)
    } catch (err) {
      console.error('Error fetching rates:', err)
      setError(true)
      applyLastKnown()
    } finally {
      setLoading(false)
    }
  }, [applyRates, applyLastKnown])

  // Cargar al montar y reintentar al recuperar la conexión.
  useEffect(() => {
    // Al hidratar, `isOnline` aún es el del servidor: se mira también el navegador.
    if (!isOnline || !navigator.onLine) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false)
      applyLastKnown()
      return
    }
    fetchRates()
  }, [isOnline, fetchRates, applyLastKnown])

  const formatLastUpdate = useCallback((lastUpdate: string) => {
    if (lastUpdate === '---') return '---'
    try {
      const date = new Date(lastUpdate)
      return date.toLocaleString('es-VE', {
        timeZone: 'America/Caracas',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    } catch {
      return lastUpdate
    }
  }, [])

  return {
    rates,
    previousRates,
    loading,
    isStale: error,
    isOffline: !isOnline,
    error,
    lastKnownDay: outdated && rates.lastUpdate !== '---' ? formatRateDay(rates.lastUpdate) : null,
    fetchRates,
    formatLastUpdate,
  }
}
