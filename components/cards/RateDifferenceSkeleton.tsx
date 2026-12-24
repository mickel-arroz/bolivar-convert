import { Card, CardContent } from '@/components/ui/card'

export const RateDifferenceSkeleton = () => {
  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardContent className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <div className="h-5 w-24 animate-pulse rounded bg-muted" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
            <div className="size-4 shrink-0 rounded-full bg-muted/50" />
            <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
          </div>
        </div>
        <div className="flex flex-col gap-2 md:items-end">
          <div className="h-8 w-32 animate-pulse rounded bg-muted" />
          <div className="h-3 w-44 animate-pulse rounded bg-muted" />
        </div>
      </CardContent>
    </Card>
  )
}
