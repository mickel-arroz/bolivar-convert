/**
 * Paleta de colores personalizables para cuentas y categorías. Los valores son
 * variables CSS definidas en globals.css (`:root` y `.dark`), por lo que se
 * adaptan automáticamente a modo claro y oscuro (regla 3 del proyecto).
 */
export const WALLET_COLORS = [
  'var(--wallet-red)',
  'var(--wallet-orange)',
  'var(--wallet-amber)',
  'var(--wallet-green)',
  'var(--wallet-teal)',
  'var(--wallet-blue)',
  'var(--wallet-indigo)',
  'var(--wallet-purple)',
  'var(--wallet-pink)',
] as const

export const WALLET_COLOR_NAMES: Record<(typeof WALLET_COLORS)[number], string> = {
  'var(--wallet-red)': 'Rojo',
  'var(--wallet-orange)': 'Naranja',
  'var(--wallet-amber)': 'Ámbar',
  'var(--wallet-green)': 'Verde',
  'var(--wallet-teal)': 'Turquesa',
  'var(--wallet-blue)': 'Azul',
  'var(--wallet-indigo)': 'Índigo',
  'var(--wallet-purple)': 'Morado',
  'var(--wallet-pink)': 'Rosa',
}

/**
 * Color por defecto (gris) cuando el usuario no elige ninguno. Variable propia, no
 * `--muted-foreground`: en modo oscuro tiene un gris más claro para que se lea sobre el
 * fondo, y en claro vale lo mismo que antes.
 */
export const DEFAULT_ACCOUNT_COLOR = 'var(--wallet-gray)'

/** El gris por defecto de antes: categorías guardadas con él se siguen leyendo como «sin color». */
const LEGACY_DEFAULT_COLOR = 'var(--muted-foreground)'

/**
 * El mismo color con el tono justo para leerse como texto en cada tema (4,5:1). Es solo para
 * dibujar: lo guardado, los iconos y las barras conservan el color elegido.
 */
export const textColor = (color: string): string =>
  `oklch(from ${color} clamp(var(--text-l-min), l, var(--text-l-max)) c h)`

export const isDefaultColor = (value: string | undefined): boolean =>
  !value || value === DEFAULT_ACCOUNT_COLOR || value === LEGACY_DEFAULT_COLOR
