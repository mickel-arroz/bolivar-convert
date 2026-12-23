'use client'

import { useEffect, useMemo, useState } from 'react'
import { CurrencyId, getCurrency } from '@/constants/currencies'
import { Account, CommissionType, WalletApi } from '@/hooks/useWallet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { ACCOUNT_ICON_KEYS, getAccountIcon } from '@/constants/walletCategories'
import { cn } from '@/lib/utils'
import { notify } from '@/lib/notify'
import { parseSigned } from '@/lib/wallet/compute'
import { round2 } from '@/lib/wallet/monthClose'
import { isAccountCurrencyLocked } from '@/lib/wallet/planMoney'
import { formatMoney } from './format'
import { Field, AmountField, CommissionField, CurrencyToggle, ColorPicker } from './fields'

interface AccountFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
  editing?: Account | null
}

export function AccountFormDialog({ open, onOpenChange, wallet, editing }: AccountFormDialogProps) {
  const { state, addAccount, updateAccount, setAccountBalance, accountFunds } = wallet
  const currencyLocked = !!editing && isAccountCurrencyLocked(state, editing.id)
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState<CurrencyId>('VES')
  const [balance, setBalance] = useState('')
  const [icon, setIcon] = useState('wallet')
  const [color, setColor] = useState<string | undefined>(undefined)
  const [commission, setCommission] = useState('')
  const [commissionType, setCommissionType] = useState<CommissionType>('percent')

  // El campo "Saldo" significa **Saldo de la cuenta**: quien lo abre está cuadrando
  // contra su banco, y su banco no sabe nada de sus planes de ahorro (ADR 0002).
  const editingFunds = useMemo(
    () => (editing ? accountFunds.find((f) => f.accountId === editing.id) : undefined),
    [editing, accountFunds]
  )
  const editingBalance = editingFunds?.balance ?? 0
  const inGoals = editingFunds?.inGoals ?? 0
  const newBalance = parseSigned(balance)
  // Solo cuenta como cambio lo que difiere del saldo prellenado, que va redondeado.
  const balanceChanged = !!editing && newBalance !== round2(editingBalance)
  const belowPlans = balanceChanged && newBalance < editingBalance && round2(inGoals) - newBalance > 0

  // Sincronizar el formulario al abrir / cambiar el objeto en edición
  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName(editing?.name ?? '')
      setCurrency(editing?.currency ?? 'VES')
      // En edición el campo muestra el saldo actual calculado; en creación queda vacío (opcional).
      setBalance(editing ? String(Math.round(editingBalance * 100) / 100) : '')
      setIcon(editing?.icon ?? 'wallet')
      setColor(editing?.color)
      setCommission(editing?.commission ?? '')
      setCommissionType(editing?.commissionType ?? 'percent')
    }
  }, [open, editing, editingBalance])

  const handleSubmit = () => {
    if (!name.trim() || belowPlans) return
    const commissionValue = commission.trim() || undefined
    const commissionTypeValue = commissionValue ? commissionType : undefined
    if (editing) {
      if (balanceChanged && !setAccountBalance(editing.id, newBalance)) {
        notify.error('El saldo no puede ser menor que lo que la cuenta tiene en planes')
        return
      }
      updateAccount(editing.id, {
        name: name.trim(),
        currency,
        icon,
        color,
        commission: commissionValue,
        commissionType: commissionTypeValue,
      })
    } else {
      addAccount(name, currency, balance, icon, color, commissionValue, commissionTypeValue)
    }
    notify.success(editing ? 'Cuenta actualizada' : 'Cuenta creada')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cuenta' : 'Nueva cuenta'}</DialogTitle>
          <DialogDescription>
            Una cuenta agrupa tus movimientos en una misma moneda.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <Field label="Nombre">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Efectivo, Banco, Zelle…"
              autoFocus
            />
          </Field>

          <Field
            group
            label="Moneda"
            hint={
              currencyLocked
                ? 'No se puede cambiar: la cuenta ya tiene movimientos o dinero en planes. Para otra moneda, crea otra cuenta y haz un traspaso.'
                : undefined
            }
          >
            <CurrencyToggle value={currency} onChange={setCurrency} disabled={currencyLocked} />
          </Field>

          <Field group label="Icono">
            <div className="grid grid-cols-5 gap-1.5">
              {ACCOUNT_ICON_KEYS.map((key) => {
                const Icon = getAccountIcon(key)
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIcon(key)}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-lg border transition-all',
                      icon === key
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border/50 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon className="size-5" />
                  </button>
                )
              })}
            </div>
          </Field>

          <Field group label="Color">
            <ColorPicker value={color} onChange={setColor} />
          </Field>

          <AmountField
            label="Saldo de la cuenta"
            hint={
              editing
                ? 'Lo que dice tu banco, planes de ahorro incluidos. Si lo cambias, se ajusta al nuevo valor y los movimientos futuros lo afectan desde ahí.'
                : 'Opcional. El saldo se ajusta con tus movimientos.'
            }
            value={balance}
            onValueChange={setBalance}
          />
          {belowPlans && editing && (
            <p className="-mt-2 text-sm text-destructive">
              Esta cuenta tiene {formatMoney(inGoals, editing.currency)} en planes de ahorro, así que su
              saldo no puede ser menor. Retira antes {formatMoney(inGoals - newBalance, editing.currency)}{' '}
              de tus planes.
            </p>
          )}

          <CommissionField
            hint="Opcional. Se prellena al registrar movimientos con esta cuenta."
            type={commissionType}
            onTypeChange={setCommissionType}
            value={commission}
            onValueChange={setCommission}
            currencySymbol={getCurrency(currency).symbol}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim()}>
            {editing ? 'Guardar' : 'Crear cuenta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
