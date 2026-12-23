import { Button } from '@/components/ui/button'
import { PlusIcon, TransferIcon } from '@/components/icons'
import { WalletDialogs } from './dialogs'

interface QuickActionsProps {
  dialogs: WalletDialogs
  accountCount: number
}

/** «+» fijo del teléfono. El Footer reserva su espacio al detectar `data-floating-action`. */
export function FloatingExpenseButton({ dialogs, accountCount }: QuickActionsProps) {
  return (
    <Button
      data-floating-action
      aria-label="Nuevo gasto"
      onClick={() => dialogs.openNewTransaction('expense')}
      disabled={accountCount === 0}
      className="fixed right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 size-14 rounded-full shadow-lg md:hidden"
    >
      <PlusIcon className="size-6" />
    </Button>
  )
}

/** Botones de la laptop; en el teléfono los cubren el «+» y la cabecera de Movimientos. */
export function QuickActions({ dialogs, accountCount }: QuickActionsProps) {
  return (
    <div
      role="group"
      aria-label="Registrar movimiento"
      className="hidden shrink-0 items-center gap-2 md:flex"
    >
      <Button
        size="lg"
        onClick={() => dialogs.openNewTransaction('expense')}
        disabled={accountCount === 0}
      >
        <PlusIcon /> Gasto
      </Button>
      <Button
        size="lg"
        variant="outline"
        onClick={() => dialogs.openNewTransaction('income')}
        disabled={accountCount === 0}
      >
        <PlusIcon /> Ingreso
      </Button>
      <Button
        size="lg"
        variant="outline"
        onClick={dialogs.openTransfer}
        disabled={accountCount < 2}
      >
        <TransferIcon /> Traspaso
      </Button>
    </div>
  )
}
