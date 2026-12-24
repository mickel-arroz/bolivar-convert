'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MenuIcon, GripVerticalIcon } from '@/components/icons'
import { 
  Sheet, 
  SheetContent, 
  SheetTrigger, 
  SheetTitle,
  SheetHeader
} from '@/components/ui/sheet'
import { SITE_CONFIG } from '@/constants/site'
import { cn } from '@/lib/utils'
import { useNavOrder } from '@/hooks/useNavOrder'
import { SortableNavList } from '@/components/navbar/SortableNavList'

export function MobileNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { orderedItems, isMounted, reorder, resetOrder } = useNavOrder()

  // El menú se cierra cuando la ruta ya cambió: cerrarlo en el mismo clic del enlace haría
  // que su entrada del historial (el "atrás" que lo cierra) deshiciera la navegación.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false)
  }, [pathname])

  return (
    <nav className="md:hidden fixed bottom-(--nav-bottom) left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-lg h-16 rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_25px_100px_rgba(0,0,0,0.7)] bg-background/60 backdrop-blur-md border border-border/50">
      {/* Contenedor de Elementos - Relativo para estar sobre las capas de cristal y con flex para el layout */}
      <div className="relative z-10 flex items-center justify-around h-full w-full px-2">
        {orderedItems.slice(0, 3).map((item) => {
          const isActive = pathname === item.href
          return (
            <Link 
              key={item.href}
              href={item.href} 
              className={cn(
                "flex flex-col items-center justify-center gap-1 transition-all active:scale-90 flex-1 min-w-0 h-14 rounded-xl",
                // El orden guardado solo se conoce en el dispositivo: sin esto se vería cambiar.
                !isMounted && "invisible",
                isActive 
                  ? "text-primary bg-primary/10 border border-primary/20 shadow-[0_2px_8px_rgba(var(--primary),0.1)]" 
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <div className="w-5 h-5 flex items-center justify-center">
                {item.icon}
              </div>
              <span className="text-xs font-bold">{item.shortLabel}</span>
            </Link>
          )
        })}

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger 
            render={
              <button className="flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-foreground transition-all active:scale-90 focus:outline-none flex-1 min-w-0 h-14">
                <MenuIcon className="w-5 h-5" />
                <span className="text-xs font-bold">Más</span>
              </button>
            }
          />
          <SheetContent 
            side="bottom" 
            className="max-h-[85dvh] rounded-t-2xl border-t border-white/20 dark:border-white/10 bg-background/60 dark:bg-black/40 backdrop-blur-3xl p-0 flex flex-col"
          >
            <SheetHeader className="p-6 border-b border-border/10">
              <SheetTitle className="text-left">
                <span className="text-xl font-black brand-font">{SITE_CONFIG.name}</span>
              </SheetTitle>
            </SheetHeader>

            <div className="min-h-0 flex-1 overflow-y-auto p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between px-1">
                <p className="text-xs text-muted-foreground font-medium">
                  Mantén presionado{' '}
                  <GripVerticalIcon className="inline w-3 h-3 -mt-0.5" /> para reordenar
                </p>
                <button
                  type="button"
                  onClick={resetOrder}
                  className="relative touch-target text-xs text-muted-foreground hover:text-foreground font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded px-1"
                >
                  Restablecer
                </button>
              </div>
              <SortableNavList
                items={orderedItems}
                pathname={pathname}
                reorder={reorder}
                onNavigate={() => setOpen(false)}
              />
            </div>

            <div className="p-8 pb-[calc(2rem+env(safe-area-inset-bottom))] border-t border-border/10 bg-muted/20 flex flex-col items-center gap-2">
              <p className="text-xs text-muted-foreground font-medium">
                Desarrollado por{' '}
                <a
                  href={SITE_CONFIG.links.github}
                  target="_blank"
                  rel="noreferrer"
                  className="relative touch-target inline-block text-foreground underline underline-offset-4 decoration-border/50 hover:decoration-foreground transition-colors"
                >
                  {SITE_CONFIG.author}
                </a>
                <span className="mx-2">|</span>
                <a
                  href={SITE_CONFIG.links.portfolio}
                  target="_blank"
                  rel="noreferrer"
                  className="relative touch-target inline-block text-foreground underline underline-offset-4 decoration-border/50 hover:decoration-foreground transition-colors"
                >
                  Portafolio
                </a>
              </p>
              <p className="text-xs text-muted-foreground">
                &copy; {new Date().getFullYear()}
              </p>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  )
}
