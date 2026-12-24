import { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function RateBadge({
  children,
  className,
  ...props
}: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground', className)}
      {...props}
    >
      {children}
    </div>
  )
}
