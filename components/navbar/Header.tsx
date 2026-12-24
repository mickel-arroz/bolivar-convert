'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import {
  MoonIcon,
  SunIcon
} from '@/components/icons'

import { Button } from '@/components/ui/button'
import { AuthMenu } from '@/components/navbar/AuthMenu'
import { cn } from '@/lib/utils'

import { SITE_CONFIG, NAV_ITEMS } from '@/constants/site'

export function Header() {
  const { setTheme, theme } = useTheme()
  const pathname = usePathname()

  return (
    <header className="sticky top-[calc(1rem+env(safe-area-inset-top))] z-50 w-[calc(100%-2rem)] max-w-7xl mx-auto flex justify-center h-14 transition-all duration-500">
      <div className="w-full px-4 sm:px-6 md:px-4 lg:px-6 flex items-center justify-between h-full rounded-2xl shadow-[0_8px_32px_0_rgba(0,0,0,0.08)] dark:shadow-[0_20px_80px_rgba(0,0,0,0.5)] bg-background/60 backdrop-blur-md border border-border/50">
        {/* LEFT SECTION */}
        <div className="flex items-center gap-8 z-20">
          {/* Desktop: Title + Nav */}
          <div className="flex items-center gap-6 lg:gap-8">
            <Link href="/" className="relative touch-target flex items-center">
              <span className="text-xl font-black tracking-tighter text-foreground brand-font whitespace-nowrap">
                {SITE_CONFIG.name}
              </span>
            </Link>
            <nav className="hidden md:flex items-center gap-4 lg:gap-7 text-xs lg:text-sm font-bold whitespace-nowrap">
              {NAV_ITEMS.map((item) => {
                const isActive = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'relative touch-target transition-all hover:text-primary',
                      isActive
                        ? 'text-foreground'
                        : 'text-muted-foreground dark:text-foreground/70'
                    )}
                  >
                    {item.label}
                    {isActive && (
                      <span className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded-full bg-primary" />
                    )}
                  </Link>
                )
              })}
            </nav>
          </div>
        </div>

        {/* RIGHT SECTION */}
        <div className="flex items-center gap-2 z-20">
          <Button
            variant="ghost"
            className="w-9 px-0 [--touch-inset-x:initial]"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <SunIcon className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <MoonIcon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            <span className="sr-only">Cambiar tema</span>
          </Button>
          <AuthMenu />
        </div>
        
      </div>
    </header>
  )
}
