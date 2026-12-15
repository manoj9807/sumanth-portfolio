import { expect, test, type Page } from '@playwright/test';
import { ready, toProgress } from './helpers';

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

/** Every pixel's [r, g, b] in a w×h patch at (x, y), from one screenshot. */
async function patch(page: Page, x: number, y: number, width: number, height: number): Promise<number[][]> {
  const png = await page.screenshot({ clip: { x, y, width, height } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height).data;
    const out: number[][] = [];
    for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]]);
    return out;
  }, png.toString('base64'));
}

test('after the cut a slit stays open on the glowing eye; scrolling opens it, and it closes again at the top', async ({ page }) => {
  await ready(page);
  const slit = page.locator('#slit');
  await expect(slit).toBeVisible();
  const gap = await slit.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--gap')));
  expect(gap).toBeGreaterThan(40);
  expect(gap).toBeLessThan(160);
  const { width, height } = page.viewportSize()!;
  // The eye glows red in the middle of the slit (polled: it blinks now and then). Its core burns near-white and
  // its glow shifts from frame to frame, so look for the red glow anywhere in a small patch around the centre.
  await expect
    .poll(
      async () => {
        const px = await patch(page, Math.round(width / 2) - 32, Math.round(height / 2) - 10, 64, 20);
        return px.some(([r, g]) => r > 90 && r > 2 * g);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  expect(Math.max(...(await pixel(page, Math.round(width / 2), Math.round(height * 0.25))))).toBeLessThanOrEqual(10);
  await toProgress(page, 0.1);
  await expect(slit).toBeHidden();
  await toProgress(page, 0);
  await expect(slit).toBeVisible();
});

test('the cut crackles with violet electricity', async ({ page }) => {
  await ready(page);
  const gap = await page.locator('#slit').evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--gap')));
  const { width, height } = page.viewportSize()!;
  const band = Math.round(gap + 60);
  const top = Math.round(height / 2 - band / 2);
  // Arcs flicker: poll the band around the cut, leaving out the middle 30 % of columns (the eye). The pixels are
  // counted in the page (shipping a whole band out is too slow for software rendering).
  await expect
    .poll(
      async () => {
        const png = await page.screenshot({ clip: { x: 0, y: top, width, height: band } });
        return page.evaluate(async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
          c.drawImage(img, 0, 0);
          const d = c.getImageData(0, 0, img.width, img.height).data;
          let violet = 0;
          for (let i = 0; i < d.length; i += 4) {
            const x = (i / 4) % img.width;
            if (x >= img.width * 0.35 && x <= img.width * 0.65) continue;
            if (d[i + 2] > 150 && d[i + 2] > d[i + 1] + 30 && d[i] < 250) violet++;
          }
          return violet;
        }, png.toString('base64'));
      },
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0);
});

test('resizing keeps the crack across the screen with the eye centred', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 900, height: 700 });
  const canvas = page.locator('#slit canvas');
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width)).toBe(Math.round(900 * Math.min(dpr, 2)));
  await expect
    .poll(
      async () => {
        const px = await patch(page, 450 - 32, 350 - 10, 64, 20);
        return px.some(([r, g]) => r > 90 && r > 2 * g);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  // Above the crack it is still black.
  expect(Math.max(...(await pixel(page, 450, 120)))).toBeLessThanOrEqual(10);
});
