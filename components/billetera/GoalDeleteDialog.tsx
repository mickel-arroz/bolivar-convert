'use client'

import { useMemo } from 'react'
import { Goal, WalletApi } from '@/hooks/useWallet'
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
import { computePlanSources } from '@/lib/wallet/compute'
import { computeLooseMoney } from '@/lib/wallet/planMoney'
import { notify } from '@/lib/notify'
import { formatMoney } from './format'

interface GoalDeleteDialogProps {
  goal: Goal | null
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
}

/** Confirma la eliminación de un plan: lo aportado desde cada cuenta vuelve a su Disponible. */
export function GoalDeleteDialog({ goal, onOpenChange, wallet }: GoalDeleteDialogProps) {
  const { state, removeGoal } = wallet

  const byAccount = useMemo(
    () =>
      goal ? computePlanSources(state.goalContributions, goal.id).filter((p) => p.amount >= 0.005) : [],
    [state.goalContributions, goal]
  )
  const loose = goal ? computeLooseMoney(state.goalContributions, goal.id) : 0

  if (!goal) return null

  const accountName = (id: string) => state.accounts.find((a) => a.id === id)?.name ?? 'Cuenta'

  const handleDelete = () => {
    removeGoal(goal.id)
    notify.success('Plan de ahorro eliminado')
    onOpenChange(false)
  }

  return (
    <AlertDialog open={!!goal} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar plan de ahorro</AlertDialogTitle>
          <AlertDialogDescription>
            Se eliminará «{goal.name}» y su historial de aportes. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-3 text-sm">
          {byAccount.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-lg bg-muted/40 p-3">
              <span className="text-xs font-semibold text-muted-foreground">Vuelve a «Disponible»</span>
              {byAccount.map(({ accountId, amount }) => (
                <div key={accountId} className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="min-w-0 truncate">{accountName(accountId)}</span>
                  <span className="ml-auto min-w-0 text-right wrap-anywhere font-semibold tabular-nums text-green-700 dark:text-green-400">
                    {formatMoney(amount, goal.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {loose > 0 && (
            <p className="text-muted-foreground">
              Además, {formatMoney(loose, goal.currency)} no tienen cuenta: solo se quitan del plan y
              ninguna cuenta cambia.
            </p>
          )}

          {byAccount.length === 0 && loose === 0 && (
            <p className="text-muted-foreground">El plan no tiene dinero.</p>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button variant="destructive" onClick={handleDelete}>
            Eliminar
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
