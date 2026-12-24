import type { MetadataRoute } from 'next'
import { NEW_EXPENSE_URL } from '@/lib/newExpenseShortcut'
import { THEME_COLORS } from '@/lib/themeColor'

const shortcutIcons = (name: string): MetadataRoute.Manifest['icons'] => [
  { src: `/shortcut-${name}-96.png`, sizes: '96x96', type: 'image/png' },
  { src: `/shortcut-${name}-maskable-192.png`, sizes: '192x192', type: 'image/png', purpose: 'maskable' }
]

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Bolívar Convert',
    short_name: 'Bolívar Convert',
    description: 'Tasas de cambio del Banco Central de Venezuela y Binance',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: THEME_COLORS.dark,
    theme_color: THEME_COLORS.dark,
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml'
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png'
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png'
      },
      {
        src: '/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ],
    shortcuts: [
      { name: 'Nuevo gasto', url: NEW_EXPENSE_URL, icons: shortcutIcons('nuevo-gasto') },
      { name: 'Convertir', url: '/convertir', icons: shortcutIcons('convertir') }
    ]
  }
}
