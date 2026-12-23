'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { TrendingUpIcon } from '@/components/icons'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TITLE_CLASS =
  'bg-linear-to-br from-foreground to-muted-foreground bg-clip-text font-black tracking-tighter text-transparent'

export function NotFoundView() {
  const router = useRouter()
  const goBack = () => (window.history.length > 1 ? router.back() : router.push('/'))

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center text-center animate-in fade-in slide-in-from-bottom-4 duration-700 motion-reduce:animate-none">
      <p className={cn(TITLE_CLASS, 'px-2 text-8xl leading-none md:text-9xl')}>404</p>
      <h1 className={cn(TITLE_CLASS, 'mt-6 px-1 text-3xl')}>Página no encontrada</h1>
      <p className="mt-2 text-sm text-balance text-muted-foreground md:text-base">
        La dirección está mal escrita o la página ya no existe.
      </p>
      <div className="mt-8 grid w-full grid-cols-2 gap-3 sm:flex sm:justify-center">
        <Link href="/" className={cn(buttonVariants(), 'h-11 px-5 sm:h-10')}>
          <TrendingUpIcon /> Ver las tasas
        </Link>
        <Button variant="outline" className="h-11 px-5 sm:h-10" onClick={goBack}>
          Volver atrás
        </Button>
      </div>
    </div>
  )
}
