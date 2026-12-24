import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RateDifferenceCard } from '@/components/cards/RateDifferenceCard'

afterEach(() => vi.restoreAllMocks())

it('la Comparativa se muestra aunque el dispositivo no permita guardar', async () => {
  const blocked = () => {
    throw new DOMException('bloqueado', 'SecurityError')
  }
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)

  await act(async () => {
    render(<RateDifferenceCard rates={{ bcvUsd: '100', binanceUsdAvg: '150', lastUpdate: '' }} />)
  })

  expect(screen.getByText('+50,00%')).toBeInTheDocument()
})
