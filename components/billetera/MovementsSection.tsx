'use client'

import { useMemo, useRef, useState } from 'react'
import { Rates } from '@/constants/rates'
import { WalletApi } from '@/hooks/useWallet'
import { useWalletResource } from '@/hooks/useWalletResource'
import type { MovementsPage } from '@/lib/wallet/compute'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { TransferIcon, ListIcon, LayoutIcon, ChevronRightIcon } from '@/components/icons'
import { WalletDialogs } from './dialogs'
import { FeedItem } from './feed'
import { formatDate } from './format'
import { MovementDetailDialog } from './MovementDetailDialog'
import { MovementRow } from './MovementRow'
import { MOVEMENT_LIST } from './layout'
import type { EditTarget } from './movementActions'
import { MovementListSkeleton } from './skeletons'
import { DeleteMovementDialog, DeleteTarget } from './DeleteMovementDialog'

interface MovementsSectionProps {
  wallet: WalletApi
  dialogs: WalletDialogs
  rates: Rates
}

/** `date` ya es el día de Caracas (AAAA-MM-DD) y la lista llega ordenada por él. */
function groupByDay(items: FeedItem[]): { date: string; items: FeedItem[] }[] {
  const days: { date: string; items: FeedItem[] }[] = []
  for (const item of items) {
    const last = days.at(-1)
    if (last?.date === item.date) last.items.push(item)
    else days.push({ date: item.date, items: [item] })
  }
  return days
}

export function MovementsSection({ wallet, dialogs, rates }: MovementsSectionProps) {
  const { state } = wallet
  const [page, setPage] = useState(1)
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget>(null)
  const [detail, setDetail] = useState<{ open: boolean; item: FeedItem | null; returnFocus: boolean }>({
    open: false,
    item: null,
    returnFocus: true,
  })
  const sectionRef = useRef<HTMLElement>(null)

  const accountById = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts])
  const categoryById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  )
  const goalById = useMemo(() => new Map(state.goals.map((g) => [g.id, g])), [state.goals])

  const { data, error } = useWalletResource<MovementsPage>(
    `/api/wallet/movements?page=${page}`,
    wallet.syncedVersion
  )

  const items = data?.items ?? []
  const totalPages = data?.totalPages ?? 1
  const total = data?.total ?? 0
  const currentPage = data?.page ?? page

  const goToPage = (next: number) => {
    setPage(next)
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const closeDetail = (returnFocus: boolean) =>
    setDetail((d) => ({ ...d, open: false, returnFocus }))

  const openEditor: Record<EditTarget['kind'], (id: string) => void> = {
    goalMovement: dialogs.openEditGoalMovement,
    tx: (id) => {
      const tx = state.transactions.find((t) => t.id === id)
      if (tx) dialogs.openEditTransaction(tx)
    },
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="movimientos"
      className="@container flex min-w-0 scroll-mt-24 flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="movimientos" className="mr-auto text-sm font-bold text-muted-foreground">
          Movimientos
        </h2>
        <Button
          size="sm"
          variant="outline"
          onClick={dialogs.openTransfer}
          disabled={state.accounts.length < 2}
          className="md:hidden"
        >
          <TransferIcon /> Traspaso
        </Button>
        <Button size="sm" variant="ghost" onClick={dialogs.openCategories}>
          <LayoutIcon /> Categorías
        </Button>
      </div>

      {error && !data ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            No se pudieron cargar los movimientos. Intenta de nuevo.
          </CardContent>
        </Card>
      ) : !data ? (
        <MovementListSkeleton rows={4} />
      ) : total === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ListIcon className="size-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              No hay movimientos todavía. Registra un ingreso, gasto o traspaso.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groupByDay(items).map((day) => (
            <section
              key={day.date}
              aria-labelledby={`movimientos-${day.date}`}
              className="flex flex-col gap-2"
            >
              <h3
                id={`movimientos-${day.date}`}
                className="text-xs font-semibold text-muted-foreground"
              >
                {formatDate(day.date)}
              </h3>
              <ul className={MOVEMENT_LIST}>
                {day.items.map((item) => (
                  <li key={item.id}>
                    <MovementRow
                      item={item}
                      accountById={accountById}
                      categoryById={categoryById}
                      goalById={goalById}
                      onOpen={() => setDetail({ open: true, item, returnFocus: true })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage <= 1}
              >
                <ChevronRightIcon className="size-4 rotate-180" /> Recientes
              </Button>
              <span className="order-first w-full text-center text-xs font-medium text-muted-foreground tabular-nums @lg:order-none @lg:w-auto">
                Página {currentPage} de {totalPages} · {total} movimientos
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
              >
                Más antiguos <ChevronRightIcon className="size-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      <MovementDetailDialog
        open={detail.open}
        onOpenChange={(open) => !open && closeDetail(true)}
        returnFocus={detail.returnFocus}
        item={items.find((i) => i.id === detail.item?.id) ?? detail.item}
        state={state}
        onEdit={({ kind, id }) => {
          closeDetail(false)
          openEditor[kind](id)
        }}
        onDelete={(target) => {
          closeDetail(false)
          setPendingDelete(target)
        }}
      />

      <DeleteMovementDialog
        target={pendingDelete}
        onClose={() => setPendingDelete(null)}
        wallet={wallet}
        rates={rates}
      />
    </section>
  )
}
