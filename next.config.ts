import type { NextConfig } from 'next'
import withSerwistInit from '@serwist/next'

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  cacheOnNavigation: true,
  // Recargar al volver la conexión borraría lo que el usuario esté escribiendo.
  reloadOnOnline: false,
  disable: process.env.NODE_ENV === 'development'
})

const nextConfig: NextConfig = {
  turbopack: {}
}

export default withSerwist(nextConfig)
