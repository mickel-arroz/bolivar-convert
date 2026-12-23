import { test, expect } from '../fixtures'

const US_FORMAT = /\d\.\d{1,2}(?!\d)|\d,\d{3}/

const SECTIONS = [
  { path: '/', shown: 'Bs. 389,95' },
  { path: '/convertir', shown: 'Bs. 389,95' },
  { path: '/historial', shown: '+1,26%' },
]

test.describe('Formato venezolano de los números', () => {
  for (const { path, shown } of SECTIONS) {
    test(`${path} no muestra números con formato estadounidense`, async ({ page }) => {
      await page.goto(path)
      await expect(page.getByText(shown).first()).toBeVisible()
      if (path === '/historial') {
        await expect(page.locator('.recharts-cartesian-axis-tick-value', { hasText: /^\d+,\d$/ }).first()).toBeVisible()
      }

      const texts = await page.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        const found: string[] = []
        while (walker.nextNode()) {
          const parent = walker.currentNode.parentElement
          if (parent && !parent.closest('script, style')) found.push(walker.currentNode.textContent ?? '')
        }
        return found
      })
      expect(texts.filter((text) => US_FORMAT.test(text))).toEqual([])
    })
  }
})
