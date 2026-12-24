import { BudgetStatusRow, WalletApi, formatMonthLabel } from '@/hooks/useWallet'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { notify } from '@/lib/notify'

interface BudgetDeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet: WalletApi
  row: BudgetStatusRow | null
  month: string
}

export function BudgetDeleteDialog({ open, onOpenChange, wallet, row, month }: BudgetDeleteDialogProps) {
  const handleDelete = () => {
    if (!row) return
    wallet.removeBudget(row.budget.id)
    notify.success('Presupuesto eliminado')
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar presupuesto</AlertDialogTitle>
          <AlertDialogDescription>
            Se eliminará el presupuesto de «{row?.categoryName}» de {formatMonthLabel(month)}. Los
            movimientos ya registrados no se ven afectados. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete}>Eliminar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
