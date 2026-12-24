import { ComponentProps, ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { FittedAmount } from '@/components/billetera/FittedAmount'
import { cn } from '@/lib/utils'
import { formatRate } from '@/lib/formatNumber'

interface RateCardProps extends ComponentProps<typeof Card> {
  label: string
  icon: ReactNode
  rate: string
  colorClass: string
  badge: ReactNode
  percentageBadge?: ReactNode
}

export function RateCard({
  label,
  icon,
  rate,
  colorClass,
  badge,
  percentageBadge,
  ...props
}: RateCardProps) {
  return (
    <Card {...props}>
      <CardContent className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', colorClass)}>
            {icon}
          </div>
          <span className="mr-auto font-semibold text-muted-foreground">{label}</span>
          {percentageBadge}
        </div>
        <FittedAmount size={2.5}>{formatRate(rate)}</FittedAmount>
        {badge}
      </CardContent>
    </Card>
  )
}
