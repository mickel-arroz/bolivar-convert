import { Card, CardContent } from '@/components/ui/card'

export const RateCardSkeleton = ({ label }: { label: string }) => {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          <div className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
          <span className="font-semibold text-muted-foreground">{label}</span>
        </div>
        <div className="my-2 h-9 w-44 animate-pulse rounded bg-muted" />
        <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      </CardContent>
    </Card>
  )
}
