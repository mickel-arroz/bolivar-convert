import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HistoryPage from '@/app/historial/page'
import { Billetera } from '@/components/billetera'
import { ConvertForm } from '@/components/convertir/ConvertForm'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))

const responses: Record<string, unknown> = {
  '/api/rates': { bcvUsd: 40, bcvEur: 45, binanceUsdAvg: 42, lastUpdate: '2026-12-23T12:00:00.000Z' },
  '/api/history?range=7d': [{ date: '2026-12-23', bcvUsd: 40 }],
}

const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => {
      throw new DOMException('Bloqueado', 'SecurityError')
    },
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url in responses ? Response.json(responses[url]) : new Response('{}', { status: 503 })
    )
  )
})

afterEach(() => {
  Object.defineProperty(window, 'localStorage', original)
  vi.unstubAllGlobals()
})

describe('con el almacenamiento del dispositivo bloqueado', () => {
  it('Convertir funciona', async () => {
    render(<ConvertForm />)
    fireEvent.change(screen.getByLabelText('Monto a Convertir'), { target: { value: '2' } })
    expect(await screen.findByText('Bs. 80,00')).toBeInTheDocument()
  })

  it('Historial funciona', async () => {
    await act(async () => void render(<HistoryPage />))
    expect(screen.getByText('Gráfica de Evolución')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '30 días' }))
    expect(fetch).toHaveBeenLastCalledWith('/api/history?range=30d')
  })

  it('la Billetera abre en Resumen y deja cambiar de pestaña', async () => {
    render(<Billetera />)
    expect(await screen.findByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Presupuestos' }))
    expect(screen.getByRole('tab', { name: 'Presupuestos' })).toHaveAttribute('aria-selected', 'true')
  })
})
