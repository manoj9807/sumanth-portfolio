import { expect, test, type Page } from '@playwright/test';
import { ready } from './helpers';

async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(1, 1).getContext('2d')!;
    c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png.toString('base64'));
}

test('the film opens on black: after the slice only the eye shows', async ({ page }) => {
  await ready(page);
  const [r, g, b] = await pixel(page, 6, 6);
  expect(Math.max(r, g, b)).toBeLessThanOrEqual(10);
});

test('mid-film the sky is a dark violet night', async ({ page }) => {
  await page.goto('/?p=0.5');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  await page.waitForTimeout(300);
  const [r, g, b] = await pixel(page, 6, 6);
  expect(Math.max(r, g, b)).toBeLessThan(90); // night, not paper
  expect(b).toBeGreaterThan(g + 6); // violet: blue and red over green
  expect(r).toBeGreaterThanOrEqual(g);
});
