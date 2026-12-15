import { expect, test } from '@playwright/test';

test('intro plays then gets out of the way', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
});

test('while the model loads the screen is black, with a thin progress line', async ({ page }) => {
  await page.route('**/models/samurai.glb', async (r) => {
    await new Promise((f) => setTimeout(f, 2500));
    await r.continue();
  });
  await page.goto('/');
  await expect(page.locator('#intro .intro-line')).toBeVisible();
  const png = await page.screenshot({ clip: { x: 6, y: 6, width: 1, height: 1 } });
  const rgb = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(1, 1).getContext('2d')!;
    c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png.toString('base64'));
  expect(Math.max(...rgb)).toBeLessThanOrEqual(6);
});

test('reduced motion: intro is a quick fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 3_000 });
});

test('slow model: scrolling during load is held, works after intro', async ({ page }) => {
  await page.route('**/models/samurai.glb', async (r) => {
    await new Promise((f) => setTimeout(f, 2500));
    await r.continue();
  });
  await page.goto('/');
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 30_000 });
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});
