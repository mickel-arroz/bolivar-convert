import { defaultCache } from '@serwist/next/worker'
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'
import { Serwist, NetworkFirst, NetworkOnly } from 'serwist'

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

const PAGES_CACHE = 'pages'
/** Cachés de versiones antiguas que pueden contener respuestas de la API o de Supabase. */
const LEGACY_DATA_CACHES = ['apis', 'cross-origin']

/** Una redirección guardada (p. ej. de la Billetera a /login) valdría solo para la sesión de entonces. */
const isStorablePage = (response: Response) => response.status === 200 && !response.redirected

/**
 * Sin red y sin la página pedida, lleva a la de inicio si está guardada. Se redirige en vez de
 * servir su HTML en otra dirección, que la app no reconocería como suyo.
 */
async function redirectToSavedHome(request: Request) {
  if (new URL(request.url).pathname === '/') return
  const cache = await caches.open(PAGES_CACHE)
  const home = await cache.match('/', { ignoreSearch: true, ignoreVary: true })
  return home && isStorablePage(home) ? Response.redirect('/') : undefined
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    // Va primero para ganarle a las reglas de `defaultCache`: los datos (API propia y
    // Supabase) nunca se guardan (ADR 0007).
    {
      matcher: ({ sameOrigin, url }) => !sameOrigin || url.pathname.startsWith('/api/'),
      handler: new NetworkOnly()
    },
    {
      matcher: ({ request }) => request.mode === 'navigate',
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        networkTimeoutSeconds: 3,
        matchOptions: { ignoreSearch: true, ignoreVary: true },
        plugins: [
          {
            cacheWillUpdate: async ({ response }) => (isStorablePage(response) ? response : null),
            cachedResponseWillBeUsed: async ({ cachedResponse }) =>
              cachedResponse && isStorablePage(cachedResponse) ? cachedResponse : null,
            handlerDidError: ({ request }) => redirectToSavedHome(request)
          }
        ]
      })
    },
    ...defaultCache
  ]
})

/**
 * Cada build cambia los nombres de los archivos y descarta los anteriores: el HTML guardado
 * se vuelve a pedir para que las páginas visitadas sigan abriendo sin conexión. Si la red
 * falla, la instalación falla entera y sigue activa la versión anterior con sus páginas.
 */
async function refreshVisitedPages() {
  const cache = await caches.open(PAGES_CACHE)
  const urls = (await cache.keys()).map((request) => request.url)
  const responses = await Promise.all(urls.map((url) => fetch(url)))
  await Promise.all(
    responses.map((response, i) =>
      isStorablePage(response) ? cache.put(urls[i], response) : cache.delete(urls[i], { ignoreVary: true })
    )
  )
}

self.addEventListener('install', (event) => event.waitUntil(refreshVisitedPages()))
self.addEventListener('activate', (event) =>
  event.waitUntil(Promise.all(LEGACY_DATA_CACHES.map((name) => caches.delete(name))))
)

serwist.addEventListeners()
