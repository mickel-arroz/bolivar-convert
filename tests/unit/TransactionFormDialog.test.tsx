import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { TransactionFormDialog } from '@/components/billetera/TransactionFormDialog'
import type {
  Account,
  Category,
  Transaction,
  TransactionChangePlan,
  TransactionType,
  WalletApi,
} from '@/hooks/useWallet'
import type { Rates } from '@/constants/rates'

const RATES: Rates = {
  bcvUsd: '40',
  bcvEur: '45',
  binanceUsdAvg: '42',
  lastUpdate: '2026-09-21T00:00:00.000Z',
}

const accounts = [
  { id: 'a1', name: 'Efectivo', currency: 'VES', icon: 'wallet', openingBalance: '0' },
  {
    id: 'a2',
    name: 'Banco',
    currency: 'VES',
    icon: 'wallet',
    openingBalance: '0',
    commission: '2',
    commissionType: 'percent',
  },
] as Account[]

const categories = [
  { id: 'cat_food', name: 'Comida', kind: 'expense', icon: 'food' },
  { id: 'cat_other_exp', name: 'Otros gastos', kind: 'expense', icon: 'other' },
  { id: 'cat_other_inc', name: 'Otros ingresos', kind: 'income', icon: 'other' },
] as Category[]

const expense: Transaction = {
  id: 't1',
  type: 'expense',
  accountId: 'a1',
  categoryId: 'cat_food',
  amount: '40',
  date: '2026-09-10',
  createdAt: '2026-09-10T00:00:00.000Z',
}

const NO_PLAN: TransactionChangePlan = { corrections: [], ratesMissing: false }

interface Options {
  editing?: Transaction
  defaultType?: TransactionType
  accounts?: Account[]
  shoppingItems?: unknown[]
  plan?: TransactionChangePlan
}

function renderDialog({
  editing,
  defaultType,
  accounts: list = accounts,
  shoppingItems = [],
  plan = NO_PLAN,
}: Options = {}) {
  const addTransaction = vi.fn(() => true)
  const updateTransaction = vi.fn(() => ({ ok: true }))
  const wallet = {
    state: { accounts: list, categories, shoppingItems },
    accountFunds: list.map((a) => ({ accountId: a.id, available: 100 })),
    addTransaction,
    updateTransaction,
    previewTransactionChange: vi.fn(() => plan),
  } as unknown as WalletApi
  const dialog = (open: boolean) => (
    <TransactionFormDialog
      open={open}
      onOpenChange={vi.fn()}
      wallet={wallet}
      editing={open ? editing : null}
      defaultType={defaultType}
      rates={RATES}
    />
  )
  // Como en la app: el modal ya está montado, cerrado, cuando se abre.
  const { rerender } = render(dialog(false))
  rerender(dialog(true))
  return { addTransaction, updateTransaction }
}

const moreOptions = () => screen.queryByRole('button', { name: /Más opciones/ })
const openMoreOptions = () => {
  const button = moreOptions()
  if (button?.getAttribute('aria-expanded') === 'false') fireEvent.click(button)
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = (name = 'Registrar') => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
})

describe('TransactionFormDialog — etiquetas', () => {
  it('cada campo se encuentra por su etiqueta', () => {
    renderDialog()
    openMoreOptions()

    expect(screen.getByRole('group', { name: 'Tipo' })).toContainElement(
      screen.getByRole('button', { name: 'Gasto' })
    )
    expect(screen.getByRole('textbox', { name: 'Monto' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveTextContent('Otros gastos')
    expect(screen.getByRole('combobox', { name: 'Cuenta' })).toHaveTextContent('Efectivo')
    expect(screen.getByLabelText('Fecha')).toHaveAttribute('type', 'date')
    expect(screen.getByRole('textbox', { name: 'Comisión' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nota' })).toBeInTheDocument()
  })

  it('anuncia el tipo elegido', () => {
    renderDialog({ defaultType: 'income' })
    const group = within(screen.getByRole('group', { name: 'Tipo' }))

    expect(group.getByRole('button', { name: 'Ingreso' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(group.getByRole('button', { name: 'Gasto' }))
    expect(group.getByRole('button', { name: 'Gasto' })).toHaveAttribute('aria-pressed', 'true')
    expect(group.getByRole('button', { name: 'Ingreso' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('TransactionFormDialog — lo que se guarda', () => {
  it('un gasto con todos los campos', () => {
    const { addTransaction } = renderDialog()
    type('Monto', '10+5')
    type('Fecha', '2026-09-12')
    openMoreOptions()
    fireEvent.click(screen.getByRole('button', { name: 'Bs.' }))
    type('Comisión', '1,5')
    type('Nota', 'Pan y café')
    submit()

    expect(addTransaction).toHaveBeenCalledWith({
      type: 'expense',
      accountId: 'a1',
      categoryId: 'cat_other_exp',
      amount: '15',
      commission: '1.5',
      commissionType: 'fixed',
      note: 'Pan y café',
      date: '2026-09-12',
    })
  })

  it('un ingreso sin comisión ni nota, sin abrir «Más opciones»', () => {
    const { addTransaction } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Ingreso' }))
    type('Monto', '500')
    type('Fecha', '2026-09-12')
    submit()

    expect(addTransaction).toHaveBeenCalledWith({
      type: 'income',
      accountId: 'a1',
      categoryId: 'cat_other_inc',
      amount: '500',
      commission: undefined,
      commissionType: undefined,
      note: '',
      date: '2026-09-12',
    })
  })

  it('la comisión automática de la cuenta, sin abrir «Más opciones»', () => {
    const { addTransaction } = renderDialog({ accounts: [accounts[1], accounts[0]] })
    type('Monto', '50')
    submit()

    expect(addTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'a2', amount: '50', commission: '2', commissionType: 'percent' })
    )
  })

  it('editar conserva la comisión y la nota que no se tocan', () => {
    const editing = { ...expense, commission: '3', commissionType: 'fixed' as const, note: 'Pan' }
    const { updateTransaction } = renderDialog({ editing })
    type('Monto', '45')
    submit('Guardar')

    expect(updateTransaction).toHaveBeenCalledWith(
      't1',
      {
        type: 'expense',
        accountId: 'a1',
        categoryId: 'cat_food',
        amount: '45',
        commission: '3',
        commissionType: 'fixed',
        note: 'Pan',
        date: '2026-09-10',
      },
      { rates: RATES, addExtra: true }
    )
  })
})

describe('TransactionFormDialog — avisos', () => {
  it('avisa si el monto más la comisión supera el Disponible y no deja registrar', () => {
    renderDialog({ accounts: [accounts[1], accounts[0]] })
    type('Monto', '98')
    expect(screen.getByRole('button', { name: 'Registrar' })).toBeEnabled()

    type('Monto', '99')

    expect(screen.getByText('El monto supera el Disponible de la cuenta.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar' })).toBeDisabled()
  })

  it('en un mes concluido pregunta qué hacer con la diferencia antes de guardar', async () => {
    const plan: TransactionChangePlan = {
      corrections: [
        { budgetId: 'b1', amount: 5, currency: 'VES', categoryName: 'Comida', month: '2026-09' },
      ],
      ratesMissing: false,
    }
    const { updateTransaction } = renderDialog({ editing: expense, plan })
    type('Monto', '35')
    submit('Guardar')

    expect(await screen.findByText('Guardar un cambio en un mes concluido')).toBeInTheDocument()
    expect(updateTransaction).not.toHaveBeenCalled()

    submit('Guardar y descartar')
    await waitFor(() =>
      expect(updateTransaction).toHaveBeenCalledWith('t1', expect.objectContaining({ amount: '35' }), {
        rates: RATES,
        addExtra: false,
      })
    )
  })

  it('el gasto de una compra mantiene bloqueados el tipo, el monto, la cuenta y la comisión', () => {
    renderDialog({
      editing: expense,
      shoppingItems: [{ id: 'it1', title: 'Pan', purchase: { transactionId: 't1' } }],
    })
    openMoreOptions()

    expect(screen.getByText('«Pan»')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gasto' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Monto' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Cuenta' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Comisión' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Nota' })).toBeEnabled()
  })
})

describe('TransactionFormDialog — orden y «Más opciones»', () => {
  const precedes = (a: HTMLElement, b: HTMLElement) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('pide Tipo, Monto, Categoría, Cuenta y Fecha, y el monto recibe el foco', () => {
    renderDialog()
    const fields = [
      screen.getByRole('group', { name: 'Tipo' }),
      screen.getByRole('textbox', { name: 'Monto' }),
      screen.getByRole('combobox', { name: 'Categoría' }),
      screen.getByRole('combobox', { name: 'Cuenta' }),
      screen.getByLabelText('Fecha'),
      moreOptions()!,
    ]

    fields.slice(1).forEach((field, i) => expect(precedes(fields[i], field)).toBe(true))
    expect(screen.getByRole('textbox', { name: 'Monto' })).toHaveFocus()
  })

  it('en un gasto nuevo empieza plegada y se despliega al tocarla', () => {
    renderDialog()

    expect(moreOptions()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Comisión')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nota')).not.toBeInTheDocument()

    fireEvent.click(moreOptions()!)

    expect(screen.getByLabelText('Comisión')).toBeInTheDocument()
    expect(screen.getByLabelText('Nota')).toBeInTheDocument()
  })

  it.each([
    ['con comisión', { commission: '3', commissionType: 'fixed' as const }, 'true'],
    ['con nota', { note: 'Pan' }, 'true'],
    ['sin comisión ni nota', {}, 'false'],
  ])('al editar un movimiento %s', (_, extra, expanded) => {
    renderDialog({ editing: { ...expense, ...extra } })

    expect(moreOptions()).toHaveAttribute('aria-expanded', expanded)
  })

  it('plegada, muestra la comisión aplicada y lo que suma', () => {
    renderDialog({ accounts: [accounts[1], accounts[0]] })
    expect(moreOptions()).toHaveAttribute('aria-expanded', 'false')
    expect(moreOptions()).toHaveTextContent('Comisión: 2%')

    type('Monto', '50')

    expect(moreOptions()).toHaveTextContent(/Comisión: 2%.*Bs\. 1,00/)
  })

  it('plegada, muestra una comisión fija en la moneda de la cuenta', () => {
    renderDialog({ editing: { ...expense, commission: '3', commissionType: 'fixed' } })
    fireEvent.click(moreOptions()!)

    expect(moreOptions()).toHaveTextContent(/Comisión: Bs\. 3,00/)
  })

  it('sin comisión no la menciona', () => {
    renderDialog()

    expect(moreOptions()).not.toHaveTextContent('Comisión')
  })
})
