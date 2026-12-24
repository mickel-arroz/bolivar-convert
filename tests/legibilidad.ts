import { expect, type Page } from '@playwright/test'

export const MIN_FONT = 12
export const MIN_CONTRAST = 4.5
export const MIN_TOUCH = 44
export const PHONE_WIDTHS = [320, 360, 390]
export const ALL_WIDTHS = [...PHONE_WIDTHS, 768, 1024, 1366]

/** Lo que se abre por encima de la página: si hay algo abierto, solo se mide lo último. */
const SURFACES = [
  'dialog-content',
  'alert-dialog-content',
  'sheet-content',
  'dropdown-menu-content',
  'dropdown-menu-sub-content',
  'select-content',
  'popover-content',
  'tooltip-content'
]
  .map((slot) => `[data-slot="${slot}"]`)
  .join(',')

const CONTROLS = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  ...['button', 'switch', 'tab', 'checkbox', 'radio', 'combobox', 'menuitem', 'menuitemradio', 'option'].map(
    (role) => `[role="${role}"]`
  )
].join(',')

const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]'

interface TextPiece {
  element: Element
  name: string
  fontSize: number
  colors: string[]
  opacity: number
  rects: () => DOMRect[]
}

declare global {
  interface Window {
    __legibilidad?: { pending: TextPiece[]; visible: TextPiece[]; unmeasured: string[] }
  }
}

const settle = (page: Page) =>
  page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    await Promise.race([
      Promise.allSettled(finite.map((animation) => animation.finished)),
      new Promise((resolve) => setTimeout(resolve, 1500))
    ])
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })

/** Reúne los textos visibles y los vuelve transparentes: la captura muestra solo su fondo. */
const collectTexts = (page: Page) =>
  page.evaluate(
    ({ surfaces, disabled }) => {
      const root = [...document.querySelectorAll(surfaces)].at(-1) ?? document.body
      const pieces: TextPiece[] = []

      const opacityOf = (element: Element) => {
        let opacity = 1
        for (let node: Element | null = element; node; node = node.parentElement)
          opacity *= parseFloat(getComputedStyle(node).opacity)
        return opacity
      }
      const isHidden = (element: Element) => {
        const { visibility, clipPath, clip } = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        return visibility !== 'visible' || clipPath === 'inset(50%)' || (clip !== 'auto' && box.width <= 1)
      }
      const add = (element: Element, text: string, style: CSSStyleDeclaration, rects: () => DOMRect[]) => {
        const opacity = opacityOf(element)
        if (!text.trim() || opacity === 0 || element.closest(disabled) || isHidden(element)) return
        const isOnPage = ({ width, height, right, bottom }: DOMRect) =>
          width > 1 && height > 1 && right + scrollX > 0 && bottom + scrollY > 0
        if (!rects().some(isOnPage)) return
        const own = getComputedStyle(element)
        const clipped = element.closest('[class*="bg-clip-text"]')
        const colors = clipped
          ? (getComputedStyle(clipped).backgroundImage.match(/[a-z]+\([^()]*\)/g) ?? [])
          : [element instanceof SVGElement ? own.fill : style.color]
        pieces.push({
          element,
          name: `«${text.trim().replace(/\s+/g, ' ').slice(0, 50)}»`,
          fontSize: parseFloat(own.fontSize),
          colors,
          opacity,
          rects
        })
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode
        const element = node.parentElement
        if (!element || element.closest('script, style, noscript, title, nextjs-portal')) continue
        add(element, node.textContent ?? '', getComputedStyle(element), () => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return [...range.getClientRects()]
        })
      }
      for (const field of root.querySelectorAll<HTMLInputElement>('input, textarea')) {
        const style = field.value ? getComputedStyle(field) : getComputedStyle(field, '::placeholder')
        add(field, field.value || field.placeholder, style, () => {
          const box = field.getBoundingClientRect()
          const { paddingLeft, paddingRight } = getComputedStyle(field)
          const left = parseFloat(paddingLeft)
          return [new DOMRect(box.x + left, box.y + 4, box.width - left - parseFloat(paddingRight), box.height - 8)]
        })
      }

      window.__legibilidad = { pending: pieces, visible: [], unmeasured: [] }
      const style = document.createElement('style')
      style.id = 'legibilidad'
      style.textContent = `
        *, *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important;
          text-shadow: none !important; box-shadow: none !important; pointer-events: auto !important; transition: none !important; caret-color: transparent !important }
        svg text, svg tspan { fill: transparent !important }
        [class*="bg-clip-text"] { background-image: none !important }
        nextjs-portal { display: none !important }`
      document.head.append(style)
      return pieces.map(({ name, fontSize }) => ({ name, fontSize }))
    },
    { surfaces: SURFACES, disabled: DISABLED }
  )

/** Aparta los textos que se ven en pantalla sin nada encima; si no hay, desplaza hasta el siguiente. */
const findVisible = (page: Page, scroll: boolean) =>
  page.evaluate(
    async ({ scroll }) => {
      const state = window.__legibilidad!
      const next = state.pending[0]?.element
      if (scroll) (next?.closest('svg') ?? next)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const covers = (above: Element, element: Element) => {
        if (above.contains(element) || element.contains(above)) return false
        const { backgroundColor, backdropFilter } = getComputedStyle(above)
        return backdropFilter !== 'none' || !/^rgba\(0, 0, 0, 0\)$|\/ 0(\.[0-4]\d*)?\)$/.test(backgroundColor)
      }
      const isVisible = ({ element, rects }: TextPiece) =>
        rects().every(({ left, right, top, bottom, width, height }) => {
          if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) return false
          const points = [2, width / 2, width - 2].flatMap((x) => [0.2, 0.8].map((y) => [left + x, top + height * y]))
          return points.every(([x, y]) => {
            const stack = document.elementsFromPoint(x, y)
            const index = stack.findIndex((item) => item.contains(element) || element.contains(item))
            return index >= 0 && !stack.slice(0, index).some((above) => covers(above, element))
          })
        })
      state.visible = state.pending.filter(isVisible)
      if (scroll && state.pending[0] && !state.visible.includes(state.pending[0]))
        state.unmeasured.push(state.pending.shift()!.name)
      state.pending = state.pending.filter((piece) => !state.visible.includes(piece))
      return { visible: state.visible.length, pending: state.pending.length }
    },
    { scroll }
  )

/** Mide el contraste contra los píxeles de la captura: el fondo ya compuesto por el navegador. */
const measureContrast = (page: Page, screenshot: string) =>
  page.evaluate(
    async ({ screenshot, min }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${screenshot}`
      await image.decode()
      const canvas = new OffscreenCanvas(image.width, image.height)
      const background = canvas.getContext('2d', { willReadFrequently: true })!
      background.drawImage(image, 0, 0)
      const scale = image.width / innerWidth
      const mixer = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!

      const luminance = (pixel: ArrayLike<number>) => {
        const [r, g, b] = [0, 1, 2].map((channel) => {
          const value = pixel[channel] / 255
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const contrast = (color: string, opacity: number, pixel: Uint8ClampedArray) => {
        mixer.globalAlpha = 1
        mixer.fillStyle = `rgb(${pixel[0]} ${pixel[1]} ${pixel[2]})`
        mixer.fillRect(0, 0, 1, 1)
        mixer.globalAlpha = opacity
        mixer.fillStyle = color
        mixer.fillRect(0, 0, 1, 1)
        const [light, dark] = [luminance(mixer.getImageData(0, 0, 1, 1).data), luminance(pixel)].sort((a, b) => b - a)
        return (light + 0.05) / (dark + 0.05)
      }

      const issues: string[] = []
      for (const { name, colors, opacity, rects } of window.__legibilidad!.visible) {
        const values: number[] = []
        for (const { left, top, width, height } of rects()) {
          if (width <= 1 || height <= 1) continue
          for (let column = 0; column < 12; column++) {
            for (const row of [0.3, 0.5, 0.7]) {
              const x = Math.min(image.width - 1, Math.max(0, (left + (width * (column + 0.5)) / 12) * scale))
              const y = Math.min(image.height - 1, Math.max(0, (top + height * row) * scale))
              const pixel = background.getImageData(x, y, 1, 1).data
              values.push(Math.min(...colors.map((color) => contrast(color, opacity, pixel))))
            }
          }
        }
        values.sort((a, b) => a - b)
        const value = values[Math.floor(values.length / 10)]
        if (!(value >= min)) issues.push(`${name}: contraste ${value?.toFixed(2)}`)
      }
      return issues
    },
    { screenshot, min: MIN_CONTRAST }
  )

/** Textos con letra menor a 12 px o contraste menor a 4,5:1 en el tema actual. Omite lo deshabilitado. */
export async function textIssues(page: Page): Promise<string[]> {
  await settle(page)
  const pieces = await collectTexts(page)
  const issues = pieces
    .filter(({ fontSize }) => fontSize < MIN_FONT)
    .map(({ name, fontSize }) => `${name}: letra de ${fontSize} px`)
  try {
    if (pieces.length === 0) return ['No hay ningún texto que medir']
    let { visible, pending } = await findVisible(page, false)
    while (true) {
      if (visible > 0) {
        const screenshot = await page.screenshot({ scale: 'css' })
        issues.push(...(await measureContrast(page, screenshot.toString('base64'))))
      }
      if (pending === 0) break
      ;({ visible, pending } = await findVisible(page, true))
    }
    const unmeasured = await page.evaluate(() => window.__legibilidad!.unmeasured)
    issues.push(...unmeasured.map((name) => `${name}: no se pudo medir, algo lo tapa`))
  } finally {
    await page.evaluate(() => document.getElementById('legibilidad')?.remove())
  }
  return [...new Set(issues)]
}

/**
 * Controles cuya zona táctil real mide menos de 44 px o se solapa con la de otro. Se mide
 * tocando punto a punto desde el centro: cuenta lo que recibe el toque, no el dibujo.
 */
export async function touchIssues(page: Page): Promise<string[]> {
  await settle(page)
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  return page.evaluate(
    ({ surfaces, controls, disabled, min }) => {
      const root = [...document.querySelectorAll(surfaces)].at(-1) ?? document.body
      const nameOf = (element: Element) => {
        const text = element.getAttribute('aria-label') ?? element.textContent?.trim()
        const label = text || element.getAttribute('placeholder') || element.id
        return `${element.tagName.toLowerCase()} «${label.replace(/\s+/g, ' ').slice(0, 40)}»`
      }
      const isReachable = (element: Element) => {
        const { width, height } = element.getBoundingClientRect()
        const { visibility, pointerEvents, clipPath } = getComputedStyle(element)
        return (
          width > 1 && height > 1 && visibility === 'visible' && pointerEvents !== 'none' &&
          clipPath !== 'inset(50%)' && !element.closest('[aria-hidden="true"], nextjs-portal')
        )
      }
      const ownerAt = (x: number, y: number) => {
        const hit = document.elementFromPoint(x, y)
        return hit?.closest(controls) ?? hit?.closest('label')?.control ?? null
      }
      const reach = (element: Element, x: number, y: number, dx: number, dy: number) => {
        let distance = 0
        while (distance < 60 && ownerAt(x + dx * (distance + 0.5), y + dy * (distance + 0.5)) === element) distance += 0.5
        return distance
      }
      const isPinned = (element: Element) => {
        for (let node: Element | null = element; node && node !== root; node = node.parentElement)
          if (['fixed', 'sticky'].includes(getComputedStyle(node).position)) return true
        return false
      }
      const zoneOf = (element: Element) => {
        const box = element.getBoundingClientRect()
        const zone = { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
        for (const pseudo of ['::before', '::after']) {
          const { content, position, left, top, width, height } = getComputedStyle(element, pseudo)
          if (content === 'none' || position !== 'absolute') continue
          const x = box.left + element.clientLeft + parseFloat(left)
          const y = box.top + element.clientTop + parseFloat(top)
          zone.left = Math.min(zone.left, x)
          zone.top = Math.min(zone.top, y)
          zone.right = Math.max(zone.right, x + parseFloat(width))
          zone.bottom = Math.max(zone.bottom, y + parseFloat(height))
        }
        for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
          if (getComputedStyle(node).overflow === 'visible') continue
          const clip = node.getBoundingClientRect()
          zone.left = Math.max(zone.left, clip.left)
          zone.top = Math.max(zone.top, clip.top)
          zone.right = Math.min(zone.right, clip.right)
          zone.bottom = Math.min(zone.bottom, clip.bottom)
        }
        return zone
      }

      const isCut = (element: Element) => {
        const box = element.getBoundingClientRect()
        for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
          const { overflowX } = getComputedStyle(node)
          if (['auto', 'scroll'].includes(overflowX)) return false
          const clip = node.getBoundingClientRect()
          if (overflowX !== 'visible' && (box.left < clip.left - 1 || box.right > clip.right + 1)) return true
        }
        return false
      }

      const issues: string[] = []
      const elements = [...root.querySelectorAll(controls)].filter(
        (element) => isReachable(element) && !element.matches(disabled)
      )
      const zones = elements.map((element) => ({ element, pinned: isPinned(element), ...zoneOf(element) }))
      zones.forEach((a, index) => {
        for (const b of zones.slice(index + 1)) {
          if (a.pinned !== b.pinned || a.element.contains(b.element) || b.element.contains(a.element)) continue
          const width = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (width > 1 && height > 1)
            issues.push(`${nameOf(a.element)} y ${nameOf(b.element)}: se solapan ${width.toFixed()}×${height.toFixed()} px`)
        }
      })
      for (const element of elements.filter(isCut)) issues.push(`${nameOf(element)}: cortado por su contenedor`)
      for (const element of elements) {
        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
        const box = element.getClientRects()[0]
        const x = box.left + box.width / 2
        const y = box.top + box.height / 2
        if (ownerAt(x, y) !== element) {
          issues.push(`${nameOf(element)}: algo lo tapa`)
          continue
        }
        const width = reach(element, x, y, -1, 0) + reach(element, x, y, 1, 0)
        const height = reach(element, x, y, 0, -1) + reach(element, x, y, 0, 1)
        if (width < min - 1 || height < min - 1)
          issues.push(`${nameOf(element)}: zona táctil de ${Math.round(width)}×${Math.round(height)} px`)
      }
      return issues
    },
    { surfaces: SURFACES, controls: CONTROLS, disabled: DISABLED, min: MIN_TOUCH }
  )
}

/** Lo que ensancha la página, o lo que esté abierto encima, y los textos cortados por su contenedor sin «…». */
export async function overflowIssues(page: Page): Promise<string[]> {
  await settle(page)
  return page.evaluate((surfaces) => {
    const surface = [...document.querySelectorAll(surfaces)].at(-1)
    const issues: string[] = []
    for (const box of surface ? [document.documentElement, surface] : [document.documentElement]) {
      if (box.scrollWidth <= box.clientWidth) continue
      const limit = box.getBoundingClientRect().left + box.clientWidth
      const widest = [...box.querySelectorAll('*')]
        .filter((element) => element.getBoundingClientRect().right > limit + 0.5)
        .slice(-3)
        .map((element) => `${element.tagName.toLowerCase()} «${(element.textContent ?? '').trim().slice(0, 30)}»`)
      issues.push(`desborda (${box.scrollWidth} de ${box.clientWidth} px): ${widest.join(', ')}`)
    }

    const walker = document.createTreeWalker(surface ?? document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const element = node.parentElement
      if (!node.textContent?.trim() || !element || element.closest('script, style, svg, nextjs-portal')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const { left, right, width } = range.getBoundingClientRect()
      if (width <= 1) continue
      for (let box: Element | null = element; box; box = box.parentElement) {
        const { overflowX, textOverflow, clipPath } = getComputedStyle(box)
        if (textOverflow === 'ellipsis' || clipPath === 'inset(50%)' || ['auto', 'scroll'].includes(overflowX)) break
        const edges = box.getBoundingClientRect()
        const isCut = left < edges.left - 1 || right > edges.right + 1
        if ((overflowX !== 'visible' || box === document.body) && isCut) {
          issues.push(`«${node.textContent.trim().slice(0, 40)}»: texto cortado`)
          break
        }
      }
    }
    return issues
  }, SURFACES)
}

const setTheme = (page: Page, theme: 'light' | 'dark') =>
  page.evaluate((theme) => {
    const root = document.documentElement
    const still = document.createElement('style')
    still.textContent = '* { transition: none !important }'
    document.head.append(still)
    root.classList.remove('light', 'dark')
    root.classList.add(theme)
    root.style.colorScheme = theme
    void getComputedStyle(root).color
    requestAnimationFrame(() => still.remove())
  }, theme)

interface LegibleOptions {
  isMobile: boolean
  browserName: string
  /** Anchos en los que existe lo que se mide; por defecto, todos. */
  widths?: number[]
  /** Vuelve a abrir lo que se mide: los menús y avisos se cierran al cambiar el ancho. */
  reopen?: () => Promise<void>
}

/**
 * Comprueba la pantalla tal como está, con lo que tenga abierto. Cada proyecto mide lo suyo
 * para no repetir trabajo: en Chromium, letra y contraste en los dos temas; en los teléfonos,
 * las zonas táctiles; en el escritorio, el desborde en todos los anchos.
 */
export async function expectLegible(page: Page, { isMobile, browserName, widths = ALL_WIDTHS, reopen }: LegibleOptions) {
  const size = page.viewportSize()!
  const opened = await page.locator(SURFACES).count()
  const found: Record<string, string[]> = {}
  const measure = async (where: string, issuesOf: (page: Page) => Promise<string[]>) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await reopen?.()
      const issues = await issuesOf(page)
      if ((await page.locator(SURFACES).count()) < opened) continue
      if (issues.length > 0) found[where] = issues
      return
    }
    found[where] = ['se cerró lo que se iba a medir']
  }

  if (browserName === 'chromium') {
    for (const theme of ['light', 'dark'] as const) {
      await measure(theme === 'light' ? 'tema claro' : 'tema oscuro', async (page) => {
        await setTheme(page, theme)
        return textIssues(page)
      })
    }
  }
  const measured = isMobile ? widths.filter((width) => PHONE_WIDTHS.includes(width)) : widths
  for (const width of measured) {
    await page.setViewportSize({ width, height: size.height })
    await measure(`${width} px`, isMobile ? touchIssues : overflowIssues)
  }
  await page.setViewportSize(size)
  expect.soft(found).toEqual({})
}
