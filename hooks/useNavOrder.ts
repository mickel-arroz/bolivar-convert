'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { NAV_ITEMS } from '@/constants/site'
import { deviceStorage } from '@/lib/deviceStorage'

/* ─── Storage ─── */
const STORAGE_KEY = 'bolivar_nav_order_v2'

/**
 * La v1 se guardaba aunque nadie cambiara el orden: si coincide con el orden por defecto de
 * entonces, no es una elección del usuario. Solo se lee mientras no exista la v2.
 */
const V1_STORAGE_KEY = 'bolivar_nav_order_v1'
const V1_DEFAULT_ORDER = ['/', '/convertir', '/historial', '/dividir', '/billetera']

/** Orden por defecto: el de NAV_ITEMS, identificado por href (clave estable). */
const DEFAULT_ORDER: string[] = NAV_ITEMS.map((item) => item.href)

/**
 * Reconcilia un orden guardado contra los tabs disponibles:
 * - descarta href's que ya no existen en el código
 * - anexa al final los tabs nuevos que aún no estaban guardados
 */
function reconcileOrder(saved: string[], available: string[] = DEFAULT_ORDER): string[] {
  const valid = saved.filter((href) => available.includes(href))
  const missing = available.filter((href) => !valid.includes(href))
  return [...valid, ...missing]
}

function readOrder(key: string): string[] | null {
  const parsed: unknown = JSON.parse(deviceStorage.get(key) ?? 'null')
  return Array.isArray(parsed) && parsed.every((h) => typeof h === 'string') ? parsed : null
}

function loadOrder(): string[] {
  const saved = readOrder(STORAGE_KEY)
  if (saved) return reconcileOrder(saved)

  const v1 = readOrder(V1_STORAGE_KEY)
  if (!v1) return DEFAULT_ORDER

  const v1Order = reconcileOrder(v1, V1_DEFAULT_ORDER)
  const isV1Default = v1Order.every((href, i) => href === V1_DEFAULT_ORDER[i])
  return isV1Default ? DEFAULT_ORDER : reconcileOrder(v1Order)
}

/* ─── Hook ─── */
export function useNavOrder() {
  const [isMounted, setIsMounted] = useState(false)
  const [order, setOrder] = useState<string[]>(DEFAULT_ORDER)

  // Hidratar desde localStorage al montar
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOrder(loadOrder())
    } catch {
      /* ignore parse errors */
    }
    setIsMounted(true)
  }, [])

  // Persistir en cada cambio (después del montaje)
  useEffect(() => {
    if (isMounted) {
      deviceStorage.set(STORAGE_KEY, JSON.stringify(order))
    }
  }, [order, isMounted])

  /**
   * Ítems de navegación en el orden actual.
   * Antes del montaje se devuelve el orden por defecto para coincidir con el SSR
   * y evitar hydration mismatch.
   */
  const orderedItems = useMemo(() => {
    const source = isMounted ? order : DEFAULT_ORDER
    return source
      .map((href) => NAV_ITEMS.find((item) => item.href === href))
      .filter((item): item is (typeof NAV_ITEMS)[number] => item !== undefined)
  }, [order, isMounted])

  /** Reordena moviendo `activeHref` a la posición de `overHref`. */
  const reorder = useCallback((activeHref: string, overHref: string) => {
    if (activeHref === overHref) return
    setOrder((current) => {
      const from = current.indexOf(activeHref)
      const to = current.indexOf(overHref)
      if (from === -1 || to === -1) return current
      return arrayMove(current, from, to)
    })
  }, [])

  /** Restablece el orden por defecto. */
  const resetOrder = useCallback(() => {
    setOrder(DEFAULT_ORDER)
  }, [])

  return { orderedItems, order, isMounted, reorder, resetOrder }
}
