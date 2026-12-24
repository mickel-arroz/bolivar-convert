import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const BAR = 56
const TITLE_ONLY_HEADER = { top: 24, height: 25 }

/** jsdom no calcula medidas: las del teléfono para una cabecera que solo lleva título. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(TITLE_ONLY_HEADER.top)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.dataset.slot === 'dialog-header' ? TITLE_ONLY_HEADER.height : BAR
  })
})
afterEach(() => vi.restoreAllMocks())

describe('barra compacta de un modal sin descripción', () => {
  it('muestra el título solo después de desplazarse', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Plantillas</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    )
    const popup = screen.getByRole('dialog')
    const compactTitle = () => popup.querySelector('[data-slot="dialog-bar"] p')
    const scrollTo = (top: number) => {
      popup.scrollTop = top
      fireEvent.scroll(popup)
    }

    expect(compactTitle()).toHaveClass('opacity-0')
    scrollTo(40)
    expect(compactTitle()).toHaveClass('opacity-100')
    expect(compactTitle()).toHaveTextContent('Plantillas')
    scrollTo(0)
    expect(compactTitle()).toHaveClass('opacity-0')
  })
})
