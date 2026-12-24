import { SectionHeader } from '@/components/SectionHeader'
import { useRates } from '@/hooks/useRates'

export function HistoryHeader() {
  return <SectionHeader title="Historial de Tasas" ratesState={useRates()} />
}
