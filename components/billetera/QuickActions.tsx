import { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { PlusIcon, TransferIcon, TrendingDownIcon, TrendingUpIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { WalletDialogs } from './dialogs'

interface QuickActionsProps {
  dialogs: WalletDialogs
  accountCount: number
}

const FLOATING = 'fixed z-40 size-14 rounded-full shadow-lg'

/** «+» fijo del teléfono. El Footer reserva su espacio al detectar `data-floating-action`. */
export function FloatingExpenseButton({ dialogs, accountCount }: QuickActionsProps) {
  return (
    <Button
      data-floating-action
      aria-label="Nuevo gasto"
      onClick={() => dialogs.openNewTransaction('expense')}
      disabled={accountCount === 0}
      className={cn(
        FLOATING,
        'right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(5rem+var(--nav-bottom))] md:hidden'
      )}
    >
      <PlusIcon className="size-6" />
    </Button>
  )
}

interface QuickActionItemProps {
  icon: ReactNode
  iconClass: string
  label: string
  hint: string
  disabled?: boolean
  onClick: () => void
}

function QuickActionItem({ icon, iconClass, label, hint, ...props }: QuickActionItemProps) {
  return (
    <DropdownMenuItem className="cursor-pointer gap-3 rounded-xl p-2.5" {...props}>
      <span
        className={cn('flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-5', iconClass)}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{label}</span>
        <span className="text-xs text-muted-foreground!">{hint}</span>
      </span>
    </DropdownMenuItem>
  )
}

/** «+» fijo de la laptop; en el teléfono lo cubren su «+» y la cabecera de Movimientos. */
export function QuickActionsMenu({ dialogs, accountCount }: QuickActionsProps) {
  const canTransfer = accountCount >= 2
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={accountCount === 0}
        render={
          <Button
            aria-label="Registrar movimiento"
            className={cn(
              FLOATING,
              'right-[calc(1.5rem+env(safe-area-inset-right))] bottom-[calc(1.5rem+env(safe-area-inset-bottom))] hidden md:inline-flex'
            )}
          />
        }
      >
        <PlusIcon className="size-6 transition-transform duration-200 in-data-popup-open:rotate-45" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        data-quick-actions
        side="top"
        align="end"
        sideOffset={12}
        className="flex w-72 flex-col gap-1 rounded-2xl p-2 shadow-xl"
      >
        <QuickActionItem
          icon={<TrendingDownIcon />}
          iconClass="bg-destructive/10 **:text-destructive!"
          label="Gasto"
          hint="Dinero que sale de una cuenta"
          onClick={() => dialogs.openNewTransaction('expense')}
        />
        <QuickActionItem
          icon={<TrendingUpIcon />}
          iconClass="bg-green-500/10 **:text-green-700! dark:**:text-green-400!"
          label="Ingreso"
          hint="Dinero que entra a una cuenta"
          onClick={() => dialogs.openNewTransaction('income')}
        />
        <QuickActionItem
          icon={<TransferIcon />}
          iconClass="bg-foreground/10"
          label="Traspaso"
          hint={canTransfer ? 'De una cuenta tuya a otra' : 'Necesitas al menos dos cuentas'}
          disabled={!canTransfer}
          onClick={dialogs.openTransfer}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
