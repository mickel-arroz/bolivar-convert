'use client'

import { useMemo, useState } from 'react'
import { Goal, WalletApi } from '@/hooks/useWallet'
import { CheckIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { computePlanSources } from '@/lib/wallet/compute'
import { notify } from '@/lib/notify'
import { Field } from './fields'
import { formatMoney, todayInputValue } from './format'

interface GoalCompleteDialogProps {
  goal: Goal | null
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
}

/**
 * Confirma completar un plan: su dinero se gasta (un gasto en «Planes de ahorro» por
 * cada cuenta que aportó) y el plan deja de mostrarse. Se deshace eliminando el gasto.
 */
export function GoalCompleteDialog({ goal, onOpenChange, wallet }: GoalCompleteDialogProps) {
  const { state, completeGoal } = wallet
  const [date, setDate] = useState(todayInputValue)

  const byAccount = useMemo(
    () =>
      goal ? computePlanSources(state.goalContributions, goal.id).filter((p) => p.amount >= 0.005) : [],
    [state.goalContributions, goal]
  )

  if (!goal) return null

  const accountName = (id: string) => state.accounts.find((a) => a.id === id)?.name ?? 'Cuenta'
  const close = () => {
    setDate(todayInputValue())
    onOpenChange(false)
  }

  const handleComplete = () => {
    if (!date || !completeGoal(goal.id, date)) {
      notify.error('No se pudo completar el plan')
      return
    }
    notify.success('Plan completado', `«${goal.name}» quedó como gasto en tus movimientos.`)
    close()
  }

  return (
    <AlertDialog open={!!goal} onOpenChange={(o) => !o && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Completar «{goal.name}»</AlertDialogTitle>
          <AlertDialogDescription>
            El dinero del plan se gasta: se registra como un gasto en la categoría «Planes de
            ahorro» y el plan deja de aparecer en tu lista. Solo quedará en tus movimientos.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-3 text-sm">
          {byAccount.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-lg bg-muted/40 p-3">
              <span className="text-xs font-semibold text-muted-foreground">Gasto por cuenta</span>
              {byAccount.map(({ accountId, amount }) => (
                <div key={accountId} className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="min-w-0 truncate">{accountName(accountId)}</span>
                  <span className="ml-auto min-w-0 text-right font-semibold tabular-nums text-destructive wrap-anywhere">
                    −{formatMoney(amount, goal.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <Field label="Fecha del gasto">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <p className="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
            ¿Te equivocaste? Elimina ese gasto desde Movimientos y el plan vuelve tal como estaba,
            con su dinero apartado en las mismas cuentas.
          </p>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button
            className="bg-green-700 text-white hover:bg-green-700/90 dark:bg-green-500 dark:text-black dark:hover:bg-green-500/90"
            onClick={handleComplete}
            disabled={!date}
          >
            <CheckIcon className="size-4" /> Completar plan
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
