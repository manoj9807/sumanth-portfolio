import { expect, test } from '@playwright/test';

test('loads with no errors and renders', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  expect(errors).toEqual([]);
  expect(await page.locator('#scene').boundingBox()).toMatchObject({ width: 1280, height: 720 });
});

test('re-fits canvas on resize', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('#scene')!;
        return [c.clientWidth, c.width === Math.round(390 * Math.min(devicePixelRatio, 1.5))];
      }),
    )
    .toEqual([390, true]);
});
