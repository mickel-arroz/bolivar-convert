/** Fondo de la página (`--background`) en hexadecimal: es el color de la barra del sistema. */
export const THEME_COLORS = { light: '#ffffff', dark: '#0a0a0a' }

/** Se inserta como texto en el HTML: no puede usar nada de fuera de la función. */
function syncThemeColor(doc: Document, colors: typeof THEME_COLORS) {
  const root = doc.documentElement
  const meta = doc.createElement('meta')
  meta.name = 'theme-color'
  const update = () => {
    meta.content = root.classList.contains('light') ? colors.light : colors.dark
  }
  update()
  doc.head.appendChild(meta)
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['class'] })
}

/**
 * La barra del sistema sigue el tema elegido en la app, que puede ser distinto al del
 * dispositivo. Corre antes de pintar, cuando el tema guardado aún no se ha aplicado.
 */
export const themeColorScript = `(${syncThemeColor.toString()})(document,${JSON.stringify(THEME_COLORS)})`
