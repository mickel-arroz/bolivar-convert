import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { TimeRange } from './types'

const RANGES: { id: TimeRange; label: string }[] = [
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: '1y', label: '1 año' },
  { id: 'all', label: 'Todo' },
]

interface HistoryRangeSelectorProps {
  /** `null` mientras no se conoce el rango guardado. */
  range: TimeRange | null
  onRangeChange: (range: TimeRange) => void
}

export function HistoryRangeSelector({ range, onRangeChange }: HistoryRangeSelectorProps) {
  return (
    <div className="flex w-full items-center gap-1 md:w-auto bg-muted/50 p-1 rounded-lg">
      {RANGES.map(({ id, label }) => (
        <Button
          key={id}
          variant={range === id ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onRangeChange(id)}
          aria-pressed={range === id}
          className={cn(
            "h-11 px-3 text-xs font-bold max-md:flex-1 max-sm:px-1 md:h-8",
            range === id && "bg-background shadow-sm"
          )}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}
