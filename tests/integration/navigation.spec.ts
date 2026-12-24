import { test, expect } from '../fixtures'

test.describe('Responsive Navigation Integration', () => {
  test('desktop navigation displays links natively', async ({
    page,
    isMobile
  }) => {
    test.skip(isMobile, 'Testing desktop navigation behavior')

    await page.goto('/')

    // In Desktop, the "Tasas" link is visible directly in the nav bar
    const desktopLink = page.locator('header nav').getByText('Tasas', { exact: true })
    await expect(desktopLink).toBeVisible()

    // Hamburger menu should NOT be visible
    const menuBtn = page.getByRole('button', { name: /Más/i })
    await expect(menuBtn).not.toBeVisible()
  })

  test('la barra del teléfono muestra Tasas, Convertir, Billetera y Más', async ({
    page,
    isMobile
  }) => {
    test.skip(!isMobile, 'Solo en el teléfono')

    await page.goto('/')

    const bar = page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Más' }) })
    await expect(bar.getByRole('link')).toHaveText(['Tasas', 'Convertir', 'Billetera'])
  })

  test('mobile navigation uses hamburger menu', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Testing mobile navigation behavior')

    await page.goto('/')

    // In Mobile, the Menu button should be visible in the bottom nav
    const menuBtn = page.getByRole('button', { name: /Más/i })
    await expect(menuBtn).toBeVisible()

    // Open the side sheet
    await menuBtn.click()

    // Look for the "Tasas" link inside the rendered sheet
    const sheetContent = page.getByRole('dialog') // Shadcn's Sheet uses Dialog role
    await expect(sheetContent).toBeVisible()

    // In the new mobile nav, the links are both in the bottom bar AND in the sheet
    // We check the sheet content for the link with text 'Tasas'
    const mobileLink = sheetContent.getByText('Tasas', { exact: true })
    await expect(mobileLink).toBeVisible()
  })
})

test('el modo desarrollo no registra el service worker', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Dólar Oficial (BCV)')).toBeVisible()
  await page.waitForLoadState('load')
  expect(
    await page.evaluate(async () => ({
      registro: 'serwist' in window,
      activos: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0
    }))
  ).toEqual({ registro: false, activos: 0 })
})
