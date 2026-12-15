import { expect, test } from '@playwright/test';
import { ready, toProgress } from './helpers';

test('a cue invites the first scroll, leaves once you do, and comes back at the top', async ({ page }) => {
  await ready(page);
  const cue = page.locator('[data-cue=start]');
  await expect(cue).toBeVisible();
  await expect(cue).toHaveText('Scroll to begin');
  await toProgress(page, 0.2);
  await expect(cue).toBeHidden();
  await toProgress(page, 0);
  await expect(cue).toBeVisible();
});

test('the grove says how to cut, until the first cut', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.74);
  const hint = page.locator('[data-cue=grove]');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Click a bamboo to cut it');
  await page.locator('[data-bamboo]').first().click();
  await expect(hint).toBeHidden();
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the cues say swipe and tap', async ({ page }) => {
    await ready(page);
    await expect(page.locator('[data-cue=start]')).toHaveText('Swipe up to begin');
    await toProgress(page, 0.74);
    await expect(page.locator('[data-cue=grove]')).toHaveText('Tap a bamboo to cut it');
  });
});

test('the start cue is drawn on top of the black, not under it', async ({ page }) => {
  await ready(page);
  const label = page.locator('[data-cue=start] span').first();
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  const png = await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.max(1, box.width), height: Math.max(1, box.height) } });
  const pixels = await page.evaluate(async (b64) => {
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
  // The cue's light text shows: some pixels are bright, not all the slit's black.
  expect(pixels.some(([r, g, b]) => r > 120 && g > 110 && b > 100)).toBe(true);
});
