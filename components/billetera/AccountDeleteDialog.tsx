'use client'

import { Fragment, useMemo, useState } from 'react'
import type { Account, WalletApi } from '@/hooks/useWallet'
import { AlertIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { notify } from '@/lib/notify'
import { previewAccountRemoval, type AccountPlanMoney } from '@/lib/wallet/planMoney'
import { AccountSelect } from './AccountSelect'
import { formatMoney } from './format'

interface AccountDeleteDialogProps {
  account: Account | null
  onClose: () => void
  wallet: WalletApi
}

/**
 * Confirma eliminar una cuenta. Si tiene dinero En planes pregunta a dónde va, para que
 * ningún plan se quede con dinero de una cuenta que ya no existe.
 */
export function AccountDeleteDialog({ account, onClose, wallet }: AccountDeleteDialogProps) {
  if (!account) return null
  return <AccountDeleteContent key={account.id} account={account} onClose={onClose} wallet={wallet} />
}

function AccountDeleteContent({
  account,
  onClose,
  wallet,
}: AccountDeleteDialogProps & { account: Account }) {
  const { state, removeAccount } = wallet
  const others = state.accounts.filter((a) => a.id !== account.id && a.currency === account.currency)
  const [kind, setKind] = useState<AccountPlanMoney['kind']>(others.length > 0 ? 'reassign' : 'remove')
  const [targetId, setTargetId] = useState(others.length === 1 ? others[0].id : '')

  // El Disponible de las demás cuentas ya sin los traspasos que se deshacen.
  const availableByAccount = useMemo(
    () =>
      new Map(
        previewAccountRemoval(state, account.id, { kind: 'remove' }).funds.map((f) => [f.accountId, f.available])
      ),
    [state, account.id]
  )
  const planMoney: AccountPlanMoney | null =
    kind === 'remove' ? { kind } : targetId ? { kind, accountId: targetId } : null
  const { plans, shortfalls } = previewAccountRemoval(state, account.id, planMoney ?? { kind: 'remove' })
  const hasPlans = plans.length > 0
  const canDelete = shortfalls.length === 0 && (!hasPlans || planMoney !== null)

  const dropped = new Set(state.transactions.filter((t) => t.accountId === account.id).map((t) => t.id))
  const purchased = state.shoppingItems.filter(
    (it) => it.purchase && (it.purchase.accountId === account.id || dropped.has(it.purchase.transactionId))
  ).length
  // Cada traspaso tiene otra cuenta en el otro extremo, cuyo saldo también cambia.
  const transfers = state.transfers.filter(
    (t) => t.fromAccountId === account.id || t.toAccountId === account.id
  ).length

  const handleDelete = () => {
    if (!canDelete) return
    if (!removeAccount(account.id, planMoney ?? undefined)) {
      notify.error('No se pudo eliminar la cuenta')
      return
    }
    notify.success('Cuenta eliminada')
    onClose()
  }

  return (
    <AlertDialog open onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar cuenta</AlertDialogTitle>
          <AlertDialogDescription>
            Se eliminará «{account.name}» junto con todos sus movimientos y traspasos asociados.
            {transfers > 0 &&
              ` ${transfers === 1 ? 'Su traspaso afecta' : `Sus ${transfers} traspasos afectan`} a otras cuentas: el dinero que enviaste o recibiste por ahí se deshace también en ellas y su saldo cambia.`}
            {purchased > 0 &&
              ` ${purchased === 1 ? 'Un producto pagado con esta cuenta volverá' : `${purchased} productos pagados con esta cuenta volverán`} a pendiente, porque su gasto se elimina.`}{' '}
            Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-4 text-sm">
          {hasPlans && (
            <>
              <div className="flex flex-col gap-1.5">
                <p className="font-semibold">Tiene dinero en tus planes de ahorro</p>
                {plans.map((p) => (
                  <div key={p.goalId} className="flex flex-wrap justify-between gap-x-3">
                    <span className="min-w-0 truncate text-muted-foreground">
                      {state.goals.find((g) => g.id === p.goalId)?.name ?? 'Plan'}
                    </span>
                    <span className="ml-auto min-w-0 text-right font-semibold tabular-nums wrap-anywhere">
                      {formatMoney(p.amount, account.currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div role="radiogroup" aria-label="Qué hacer con ese dinero" className="flex flex-col gap-2">
                {(
                  [
                    {
                      id: 'reassign',
                      title: 'Pasarlo a otra cuenta',
                      hint: 'Los planes conservan su monto.',
                    },
                    { id: 'remove', title: 'Quitarlo de los planes', hint: 'Cada plan baja ese monto.' },
                  ] as const
                )
                  .filter((o) => o.id === 'remove' || others.length > 0)
                  .map((o) => (
                    <Fragment key={o.id}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={kind === o.id}
                        onClick={() => setKind(o.id)}
                        className={cn(
                          'rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50',
                          kind === o.id ? 'border-primary bg-muted/50' : 'border-border hover:bg-muted/30'
                        )}
                      >
                        <span className="block font-semibold">{o.title}</span>
                        <span className="text-muted-foreground">{o.hint}</span>
                      </button>
                      {o.id === 'reassign' && kind === 'reassign' && (
                        <AccountSelect
                          label="Cuenta que recibe el dinero de los planes"
                          accounts={others}
                          availableByAccount={availableByAccount}
                          value={targetId}
                          onChange={setTargetId}
                        />
                      )}
                    </Fragment>
                  ))}
              </div>
            </>
          )}

          {shortfalls.map((s) => (
            <p key={s.accountId} className="flex items-start gap-2 font-medium text-destructive">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>
                «{state.accounts.find((a) => a.id === s.accountId)?.name}» quedaría en negativo: le
                faltarían{' '}
                {formatMoney(
                  s.missing,
                  state.accounts.find((a) => a.id === s.accountId)?.currency ?? account.currency
                )}
                .{' '}
                {hasPlans && kind === 'reassign' && s.accountId === targetId
                  ? 'Elige otra cuenta o quita el dinero de los planes.'
                  : 'Corrige su saldo o retira dinero de sus planes antes de eliminar.'}
              </span>
            </p>
          ))}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button variant="destructive" onClick={handleDelete} disabled={!canDelete}>
            Eliminar
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
