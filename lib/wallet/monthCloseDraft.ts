import type { RowPlan, Tramo } from './monthClosePlan'

/** Reparto del cierre a medio hacer: solo vive en este navegador hasta concluir el mes. */
export const MONTH_CLOSE_DRAFT_KEY = 'billetera_month_close_draft'

interface MonthCloseDraft {
  month: string
  templateId: string
  plans: Record<string, RowPlan>
}

const isTramo = (t: unknown): t is Tramo => {
  if (!t || typeof t !== 'object') return false
  const { dest, value, accountId } = t as Record<string, unknown>
  return (
    typeof dest === 'string' &&
    typeof value === 'string' &&
    (accountId === undefined || typeof accountId === 'string')
  )
}

const isRowPlan = (p: unknown): p is RowPlan => {
  if (!p || typeof p !== 'object') return false
  const { mode, tramos } = p as Record<string, unknown>
  return (
    (mode === 'percent' || mode === 'amount') &&
    Array.isArray(tramos) &&
    tramos.length > 0 &&
    tramos.every(isTramo)
  )
}

/** Lo guardado para ese mes y plantilla; vacío si no hay nada o no se puede leer. */
export function loadMonthCloseDraft(month: string, templateId: string): Record<string, RowPlan> {
  try {
    const draft = JSON.parse(localStorage.getItem(MONTH_CLOSE_DRAFT_KEY) ?? 'null') as MonthCloseDraft | null
    if (draft?.month !== month || draft.templateId !== templateId) return {}
    return Object.fromEntries(Object.entries(draft.plans ?? {}).filter(([, plan]) => isRowPlan(plan)))
  } catch {
    return {}
  }
}

export function saveMonthCloseDraft(month: string, templateId: string, plans: Record<string, RowPlan>) {
  try {
    localStorage.setItem(MONTH_CLOSE_DRAFT_KEY, JSON.stringify({ month, templateId, plans }))
  } catch {
    /* sin almacenamiento, el reparto solo dura mientras el modal esté abierto */
  }
}

export function clearMonthCloseDraft() {
  try {
    localStorage.removeItem(MONTH_CLOSE_DRAFT_KEY)
  } catch {
    /* ignore */
  }
}
