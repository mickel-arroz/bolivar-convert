import { Card, CardContent } from '@/components/ui/card'

export const RESUMEN_COLUMNS = 'grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start'
export const ACCOUNTS_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3'

/** Los movimientos de un día, en una sola tarjeta. */
export const MOVEMENT_LIST =
  'flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10'

const pulse = 'animate-pulse rounded bg-muted'

function MovementRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className={`${pulse} h-3.5 w-28`} />
        <div className={`${pulse} h-3 w-44 max-w-[70%]`} />
      </div>
      <div className={`${pulse} h-4 w-16 shrink-0`} />
    </div>
  )
}

export function AdviceSkeleton() {
  return (
    <div data-testid="advice-skeleton" className="flex flex-col gap-2 pt-1" aria-hidden>
      <div className={`${pulse} h-3.5 w-full`} />
      <div className={`${pulse} h-3.5 w-11/12`} />
      <div className={`${pulse} h-3.5 w-2/3`} />
    </div>
  )
}

export function MovementListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className={MOVEMENT_LIST}>
      {Array.from({ length: rows }).map((_, i) => (
        <MovementRowSkeleton key={i} />
      ))}
    </div>
  )
}

export function ResumenSkeleton() {
  return (
    <div className={RESUMEN_COLUMNS}>
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className={`${pulse} h-3 w-28`} />
            <div className={`${pulse} h-10 w-52`} />
            <div className="flex gap-2">
              <div className={`${pulse} h-6 w-16 rounded-full`} />
              <div className={`${pulse} h-6 w-16 rounded-full`} />
              <div className={`${pulse} h-6 w-16 rounded-full`} />
            </div>
          </CardContent>
        </Card>
        <div className={ACCOUNTS_GRID}>
          {Array.from({ length: 2 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
                  <div className="flex flex-col gap-2">
                    <div className={`${pulse} h-4 w-24`} />
                    <div className={`${pulse} h-3 w-16`} />
                  </div>
                </div>
                <div className={`${pulse} h-7 w-28`} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
      <MovementListSkeleton />
    </div>
  )
}

export function EstadisticasSkeleton() {
  return (
    <div data-testid="stats-skeleton" className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="flex flex-col gap-2">
              <div className={`${pulse} h-3 w-16`} />
              <div className={`${pulse} h-6 w-24`} />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="flex flex-col gap-4 py-2">
              <div className={`${pulse} h-4 w-40`} />
              <div className={`${pulse} h-56 w-full`} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
