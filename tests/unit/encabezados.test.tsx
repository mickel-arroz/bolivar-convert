import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HistoryPage from '@/app/historial/page'
import { Billetera } from '@/components/billetera'
import { ConvertForm } from '@/components/convertir/ConvertForm'
import { Dashboard } from '@/components/Dashboard'
import { BillSplitter } from '@/components/dividir/BillSplitter'
import { Header } from '@/components/navbar/Header'

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => null,
}))
vi.mock('@/components/navbar/AuthMenu', () => ({ AuthMenu: () => null }))
vi.mock('@/components/historial/HistoryChart', () => ({ HistoryChart: () => null }))

const RATES = {
  bcvUsd: 100,
  bcvEur: 120,
  binanceUsdAvg: 150,
  lastUpdate: '2026-12-23T12:00:00.000Z',
}

const requests: string[] = []

async function open(section: React.ReactElement) {
  await act(async () => {
    render(section)
  })
}

beforeEach(() => {
  localStorage.clear()
  requests.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requests.push(url)
      if (url === '/api/rates') return Response.json(RATES)
      if (url.startsWith('/api/history')) return Response.json([])
      if (url === '/api/wallet/state') return Response.json({ accounts: [] })
      return new Response('{}', { status: 503 })
    })
  )
})

afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['El valor del Bolívar, preciso y al instante.', <Dashboard key="t" />],
  ['Convertir', <ConvertForm key="c" />],
  ['Historial de Tasas', <HistoryPage key="h" />],
  ['Dividir Factura', <BillSplitter key="d" />],
  ['Billetera', <Billetera key="b" />],
])('Encabezado de %s', (title, section) => {
  it('tiene la fecha de las tasas, el título y nada más', async () => {
    await open(section)

    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent(title)
    expect(heading.closest('header')?.textContent).toMatch(
      new RegExp(`^Tasas del 23 dic\\.? 2026, 0?8:00 a\\. m\\.${title}$`, 'u')
    )
  })
})

it('el selector de Historial está en español', async () => {
  await open(<HistoryPage />)

  for (const name of ['7 días', '30 días', 'Todo'])
    expect(screen.getByRole('button', { name })).toBeInTheDocument()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '1 año' }))
  })
  expect(requests).toContain('/api/history?range=1y')
})

it('el botón de tema se anuncia en español', async () => {
  await open(<Header />)

  expect(screen.getByRole('button', { name: 'Cambiar tema' })).toBeInTheDocument()
})
