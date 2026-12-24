import { SITE_CONFIG, SOCIAL_LINKS } from '@/constants/site'
import { Fragment } from 'react'

export function Footer() {
  return (
    <footer className="w-full flex justify-center pb-[calc(5.5rem+var(--nav-bottom))] max-md:[main:has([data-floating-action])~&]:pb-[calc(10rem+var(--nav-bottom))] md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] mt-auto">
      <div className="w-[calc(100%-2rem)] max-w-7xl border-t pt-3">
        <div className="flex flex-col items-center justify-center gap-2 text-center">
        <p className="text-xs text-muted-foreground">
          Desarrollado por{' '}
          <a
            href={SITE_CONFIG.links.github}
            target="_blank"
            rel="noreferrer"
            className="relative touch-target inline-block font-medium underline underline-offset-4 hover:text-foreground"
          >
            {SITE_CONFIG.author}
          </a>
          {SOCIAL_LINKS.filter(link => link.label !== 'GitHub').map((link) => (
            <Fragment key={link.href}>
              {' '}&bull;{' '}
              <a
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="relative touch-target inline-block font-medium underline underline-offset-4 hover:text-foreground"
              >
                {link.label}
              </a>
            </Fragment>
          ))}
        </p>
        </div>
      </div>
    </footer>
  )
}
