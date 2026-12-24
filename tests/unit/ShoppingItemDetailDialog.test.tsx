import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ShoppingItemDetailDialog } from '@/components/billetera/ShoppingItemDetailDialog'
import type { ShoppingListItem, WalletApi } from '@/hooks/useWallet'

it('la tasa usada en la compra sale en formato venezolano', () => {
  const item = {
    id: 'p',
    listId: 'l',
    title: 'Arroz',
    price: '10',
    currency: 'USD',
    priority: 1,
    purchased: true,
    purchase: {
      accountId: 'a',
      cost: '10',
      date: '2026-12-01',
      transactionId: 't',
      rate: { source: 'bcvUsd', value: '1015.7625' },
    },
  } as unknown as ShoppingListItem
  const wallet = { state: { accounts: [], categories: [] } } as unknown as WalletApi

  render(<ShoppingItemDetailDialog open onOpenChange={vi.fn()} wallet={wallet} item={item} onEdit={vi.fn()} />)

  expect(screen.getByText('Tasa usada').parentElement).toHaveTextContent('1.015,7625')
})
