import { expect, test } from '@playwright/test'
import { mockTutorRoutes } from './mock-routes'

test.describe('tutor link /t/{token}', () => {
  test('chips → topic message → streamed reply → next-topic chips', async ({ page }) => {
    const { sent } = await mockTutorRoutes(page, { cid: 'mock-md1', token: 'mock-md1.mac' })
    await page.goto('/t/mock-md1.mac')
    await expect(page.getByTestId('navbar-primary')).toHaveText('Matematika Diskrit 1 · Mendampingi Dr. Rina Kartika')
    await expect(page.getByTestId('score-pill-text')).toHaveText('78/100  1/3')
    await page.getByRole('button', { name: 'Tabel Kebenaran' }).click()
    await expect(page.getByTestId('bubble-user')).toHaveText('Ayo mulai dari topik: Tabel Kebenaran.')
    await expect(page.getByText('Baik, kita mulai dari situ.')).toBeVisible()
    expect(sent).toEqual(['Ayo mulai dari topik: Tabel Kebenaran.'])
    await expect(page.getByTestId('topic-chips').nth(1).getByRole('button')).toHaveText(['Induksi Matematika'])
    const headers = await page.request.fetch('/t/mock-md1.mac').then(r => r.headers())
    expect(headers['x-robots-tag']).toBe('noindex, nofollow')
    expect(headers['referrer-policy']).toBe('no-referrer')
  })

  test('focus popover: hover/tap opens, skip the active checkpoint, dispute needs confirmation', async ({ page, isMobile }) => {
    await mockTutorRoutes(page, { cid: 'mock-md1', token: 'mock-md1.mac' })
    await page.goto('/t/mock-md1.mac')
    const pill = page.getByTestId('score-pill')
    if (isMobile) await pill.tap()
    else await pill.hover()
    const popover = page.getByTestId('focus-popover')
    await expect(popover).toBeVisible()
    await expect(popover.getByTestId('focus-topic')).toHaveCount(3)
    await popover.getByRole('button', { name: 'Ajukan keberatan' }).click()
    const dialog = page.getByRole('dialog', { name: 'Kirim gap ini ke dosen?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Batal' }).click()
    await expect(dialog).toBeHidden()
    if (!(await popover.isVisible())) await pill.click()
    await popover.getByRole('button', { name: 'Lewati' }).click()
    await expect(popover.getByTestId('focus-actions')).toHaveCount(0)
  })

  test('invalid link', async ({ page }) => {
    await mockTutorRoutes(page, { cid: 'mock-md1', token: 'mock-md1.mac' })
    await page.goto('/t/invalid-token')
    await expect(page.getByText('Tautan ini tidak valid.')).toBeVisible()
  })
})
