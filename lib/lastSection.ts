import { NAV_ITEMS } from '@/constants/site'

export const LAST_SECTION_KEY = 'lastVisitedPath'
/** Marca en `<html>` mientras se salta a la última sección: oculta la de inicio y evita recordarla. */
export const RESTORING_ATTRIBUTE = 'data-restoring-section'

const SECTIONS = NAV_ITEMS.map((item) => item.href)

/** Solo se recuerdan las secciones: ni el inicio de sesión ni una dirección inexistente. */
export const isSection = (path: string) => SECTIONS.includes(path)

/** Se inserta como texto en el HTML: no puede usar nada de fuera de la función. */
function restoreLastSection(win: Window, sections: string[], storageKey: string, attribute: string) {
  try {
    const alreadyOpen = win.sessionStorage.getItem('appOpened')
    win.sessionStorage.setItem('appOpened', '1')
    if (alreadyOpen || win.location.pathname !== '/' || win.location.search) return

    const installed =
      win.matchMedia('(display-mode: standalone)').matches ||
      (win.navigator as Navigator & { standalone?: boolean }).standalone === true
    const saved = win.localStorage.getItem(storageKey)
    if (!installed || !saved || saved === '/' || sections.indexOf(saved) === -1) return

    win.document.documentElement.setAttribute(attribute, '')
    win.location.replace(saved)
  } catch {}
}

/**
 * Al abrir la app instalada desde el icono, salta a la última sección. Corre antes de pintar
 * para que no se vea primero la de inicio; cualquier otra dirección se respeta.
 */
export const restoreLastSectionScript = `(${restoreLastSection.toString()})(window,${JSON.stringify(SECTIONS)},${JSON.stringify(LAST_SECTION_KEY)},${JSON.stringify(RESTORING_ATTRIBUTE)})`
