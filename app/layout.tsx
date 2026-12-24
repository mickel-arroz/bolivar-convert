import type { Metadata, Viewport } from 'next'
import { ReactNode } from 'react'
import { Geist, Geist_Mono, Montserrat } from 'next/font/google'
import './globals.css'
import 'sileo/styles.css'
import { Header } from '@/components/navbar/Header'
import { Footer } from '@/components/layout/Footer'
import { SileoToaster } from '@/components/SileoToaster'
import { MobileNav } from '@/components/navbar/MobileNav'
import { ThemeProvider } from '@/components/theme-provider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LastSectionTracker } from '@/components/LastSectionTracker'
import { OfflineBanner } from '@/components/OfflineBanner'
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { restoreLastSectionScript } from '@/lib/lastSection'
import { themeColorScript } from '@/lib/themeColor'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin']
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin']
})

const montserrat = Montserrat({
  variable: '--font-montserrat',
  subsets: ['latin'],
  weight: ['800']
})

export const metadata: Metadata = {
  title: 'Bolívar Convert',
  description: 'Tasas de cambio del Banco Central de Venezuela y Binance',
  icons: {
    icon: '/icon.svg',
    apple: '/apple-icon.png'
  },
  openGraph: {
    title: 'Bolívar Convert',
    description: 'Consulta el valor del Bolívar respecto al Dólar (BCV), Euro (BCV) y Binance P2P en tiempo real.',
    url: 'https://bolivar-convert.vercel.app',
    siteName: 'Bolívar Convert',
    locale: 'es_VE',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bolívar Convert',
    description: 'Tasas de cambio del Banco Central de Venezuela y Binance en tiempo real.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Bolívar Convert'
  },
  formatDetection: {
    telephone: false
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover'
}

export default function RootLayout({
  children
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col items-center" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: restoreLastSectionScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeColorScript }} />
        {/* Guarda la zona horaria del dispositivo en la cookie `tz` antes de hidratar: el
            servidor la lee para saber cuál es el día del usuario (ADR 0005). Solo
            reescribe si cambió, por ejemplo al viajar. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var tz=Intl.DateTimeFormat().resolvedOptions().timeZone;" +
              "if(tz&&document.cookie.split('; ').indexOf('tz='+tz)===-1){" +
              "document.cookie='tz='+tz+';path=/;max-age=31536000;samesite=lax'}}catch(e){}})();",
          }}
        />
      <Analytics />
      <SpeedInsights />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <TooltipProvider>
            <SileoToaster />
            <LastSectionTracker />
            <Header />
            <main className="flex-1 w-full pt-6">
              <OfflineBanner />
              <div className="max-w-7xl mx-auto py-6 px-4 md:px-6 md:py-10">
                {children}
              </div>
            </main>
            <Footer />
            <MobileNav />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
