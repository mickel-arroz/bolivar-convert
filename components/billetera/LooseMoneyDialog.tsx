'use client'

import { useMemo, useState } from 'react'
import type { Goal, WalletApi } from '@/hooks/useWallet'
import { getCurrency } from '@/constants/currencies'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { notify } from '@/lib/notify'
import { OVERDRAW_EPS, parseAmount } from '@/lib/wallet/compute'
import { round2 } from '@/lib/wallet/monthClose'
import { computeLooseMoney } from '@/lib/wallet/planMoney'
import { AccountSelect } from './AccountSelect'
import { AmountField, Field } from './fields'
import { formatMoney } from './format'

interface LooseMoneyDialogProps {
  goal: Goal | null
  onClose: () => void
  wallet: WalletApi
}

/** Resuelve el Dinero sin cuenta de un plan: asignarlo a una o varias cuentas, o quitarlo. */
export function LooseMoneyDialog({ goal, onClose, wallet }: LooseMoneyDialogProps) {
  if (!goal) return null
  return <LooseMoneyContent key={goal.id} goal={goal} onClose={onClose} wallet={wallet} />
}

function LooseMoneyContent({ goal, onClose, wallet }: LooseMoneyDialogProps & { goal: Goal }) {
  const { state, accountFunds, assignLooseMoney, discardLooseMoney } = wallet
  const accounts = state.accounts.filter((a) => a.currency === goal.currency)
  const availableByAccount = useMemo(
    () => new Map(accountFunds.map((f) => [f.accountId, f.available])),
    [accountFunds]
  )
  const loose = computeLooseMoney(state.goalContributions, goal.id)
  const [accountId, setAccountId] = useState(accounts.length === 1 ? accounts[0].id : '')
  // Sin escribir nada se asigna lo más que se pueda: todo, o el Disponible de la cuenta.
  const [typed, setTyped] = useState<string | null>(null)

  const available = Math.max(0, availableByAccount.get(accountId) ?? 0)
  const suggested = accountId ? Math.min(loose, available) : loose
  const shown = typed ?? (suggested > 0 ? String(round2(suggested)) : '')
  const amount = typed === null ? suggested : parseAmount(typed)
  const overLoose = amount - loose > OVERDRAW_EPS
  const overAccount = !!accountId && amount - available > OVERDRAW_EPS
  const canAssign = !!accountId && amount > 0 && !overLoose && !overAccount

  const handleAssign = () => {
    if (!canAssign) return
    if (!assignLooseMoney(goal.id, accountId, String(amount))) {
      notify.error('No se pudo asignar la cuenta')
      return
    }
    const left = loose - amount
    if (left > OVERDRAW_EPS) {
      notify.success('Cuenta asignada', `Quedan ${formatMoney(left, goal.currency)} por asignar.`)
      setTyped(null)
      setAccountId('')
      return
    }
    notify.success('Cuenta asignada')
    onClose()
  }
  const handleDiscard = () => {
    discardLooseMoney(goal.id)
    notify.success(`${formatMoney(loose, goal.currency)} quitados de «${goal.name}»`)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar cuenta</DialogTitle>
          <DialogDescription>
            «{goal.name}» tiene {formatMoney(loose, goal.currency)} sin cuenta: llegaron como sobrante
            de un presupuesto o de una cuenta que eliminaste. Elige dónde están y su Disponible bajará
            ese monto.
          </DialogDescription>
        </DialogHeader>

        {accounts.length > 0 ? (
          <div className="flex flex-col gap-4">
            <Field label="Cuenta donde está el dinero">
              <AccountSelect
                label="Cuenta donde está el dinero"
                accounts={accounts}
                availableByAccount={availableByAccount}
                value={accountId}
                onChange={setAccountId}
              />
            </Field>
            <AmountField
              label="Monto"
              hint={getCurrency(goal.currency).symbol}
              value={shown}
              onValueChange={(v) => v !== shown && setTyped(v)}
            />
            {overLoose ? (
              <p className="text-sm text-destructive">
                Solo quedan {formatMoney(loose, goal.currency)} por asignar.
              </p>
            ) : overAccount || (!!accountId && available <= 0) ? (
              <p className="text-sm text-destructive">
                Esa cuenta tiene {formatMoney(available, goal.currency)} disponibles. Reparte el monto
                entre varias cuentas o quita del plan lo que ya no tengas.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No tienes cuentas en {getCurrency(goal.currency).label}. Crea una o quita este dinero del
            plan.
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" className="text-destructive" onClick={handleDiscard}>
            Quitar {formatMoney(loose, goal.currency)} del plan
          </Button>
          <Button onClick={handleAssign} disabled={!canAssign}>
            Asignar cuenta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
