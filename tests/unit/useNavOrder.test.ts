import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach } from 'vitest'
import { useNavOrder } from '@/hooks/useNavOrder'
import { NAV_ITEMS } from '@/constants/site'

/** Donde quedaron los órdenes guardados antes de que la Billetera subiera a la barra. */
const OLD_STORAGE_KEY = 'bolivar_nav_order_v1'
const DEFAULT_HREFS = NAV_ITEMS.map((i) => i.href)

const OLD_DEFAULT = ['/', '/convertir', '/historial', '/dividir', '/billetera']

const hrefs = (items: { href: string }[]) => items.map((i) => i.href)

describe('useNavOrder Hook', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('devuelve el orden por defecto cuando no hay nada guardado', async () => {
    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(hrefs(result.current.orderedItems)).toEqual([
      '/',
      '/convertir',
      '/billetera',
      '/historial',
      '/dividir'
    ])
  })

  it('persiste el orden tras reorder y lo rehidrata', async () => {
    const { result, unmount } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    const first = DEFAULT_HREFS[0]
    const last = DEFAULT_HREFS[DEFAULT_HREFS.length - 1]

    // Mueve el último al lugar del primero
    act(() => result.current.reorder(last, first))

    expect(result.current.orderedItems[0].href).toBe(last)

    // Rehidratación: un nuevo montaje debe leer el orden guardado
    unmount()
    const { result: result2 } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result2.current.isMounted).toBe(true))
    expect(result2.current.orderedItems[0].href).toBe(last)
  })

  it('reconcilia: ignora href inexistente y anexa tabs nuevos al final', async () => {
    // Guardamos solo un href válido + uno inexistente
    const validHref = DEFAULT_HREFS[2]
    localStorage.setItem(OLD_STORAGE_KEY, JSON.stringify([validHref, '/inexistente']))

    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    const resultHrefs = hrefs(result.current.orderedItems)
    // El válido va primero, '/inexistente' se descarta, el resto se anexa en orden default
    expect(resultHrefs[0]).toBe(validHref)
    expect(resultHrefs).not.toContain('/inexistente')
    expect([...resultHrefs].sort()).toEqual([...DEFAULT_HREFS].sort())
  })

  it('quien tenía guardado el orden antiguo por defecto recibe el nuevo', async () => {
    localStorage.setItem(OLD_STORAGE_KEY, JSON.stringify(OLD_DEFAULT))

    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(hrefs(result.current.orderedItems)).toEqual(DEFAULT_HREFS)
  })

  it('quien guardó el orden antiguo antes de que existiera la Billetera recibe el nuevo', async () => {
    localStorage.setItem(OLD_STORAGE_KEY, JSON.stringify(OLD_DEFAULT.slice(0, 4)))

    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(hrefs(result.current.orderedItems)).toEqual(DEFAULT_HREFS)
  })

  it('quien tenía cualquier otro orden lo conserva', async () => {
    const custom = ['/convertir', '/', '/historial', '/dividir', '/billetera']
    localStorage.setItem(OLD_STORAGE_KEY, JSON.stringify(custom))

    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    expect(hrefs(result.current.orderedItems)).toEqual(custom)
  })

  it('quien después elige a mano el orden antiguo lo conserva al recargar', async () => {
    localStorage.setItem(OLD_STORAGE_KEY, JSON.stringify(OLD_DEFAULT))
    const { result, unmount } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))
    expect(hrefs(result.current.orderedItems)).toEqual(DEFAULT_HREFS)

    act(() => result.current.reorder('/billetera', '/dividir'))
    expect(hrefs(result.current.orderedItems)).toEqual(OLD_DEFAULT)

    unmount()
    const { result: reloaded } = renderHook(() => useNavOrder())
    await waitFor(() => expect(reloaded.current.isMounted).toBe(true))
    expect(hrefs(reloaded.current.orderedItems)).toEqual(OLD_DEFAULT)
  })

  it('resetOrder vuelve al orden por defecto', async () => {
    const { result } = renderHook(() => useNavOrder())
    await waitFor(() => expect(result.current.isMounted).toBe(true))

    act(() => result.current.reorder(DEFAULT_HREFS[DEFAULT_HREFS.length - 1], DEFAULT_HREFS[0]))
    expect(hrefs(result.current.orderedItems)).not.toEqual(DEFAULT_HREFS)

    act(() => result.current.resetOrder())
    expect(hrefs(result.current.orderedItems)).toEqual(DEFAULT_HREFS)
  })
})
