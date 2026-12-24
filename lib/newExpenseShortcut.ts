const PARAM = 'nuevo'
const VALUE = 'gasto'

export const NEW_EXPENSE_URL = `/billetera?${PARAM}=${VALUE}`

/**
 * Indica si la dirección pide un gasto nuevo y retira la petición de la entrada actual del
 * historial: recargar o volver a ella ya no la repite.
 */
export function takeNewExpenseRequest(): boolean {
  const params = new URLSearchParams(window.location.search)
  if (params.get(PARAM) !== VALUE) return false
  window.history.replaceState(null, '', window.location.pathname)
  return true
}
