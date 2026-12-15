import { expect, test } from '@playwright/test';
import { ready } from './helpers';

/** Which weather effects are drawing right now, read from the site hook after a couple of frames. */
async function visible(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => window.__site?.weather !== undefined, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  return page.evaluate(() => window.__site!.weather!.visible());
}

test('rain falls once the night is up, not in the black opening', async ({ page }) => {
  await ready(page, '/?p=0.5&freeze');
  expect((await visible(page)).rain).toBe(true);
  await ready(page, '/?p=0.01&freeze');
  expect((await visible(page)).rain).toBe(false);
});

test('reduced motion: no rain', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page, '/?p=0.5&freeze');
  expect((await visible(page)).rain).toBe(false);
});

test('leaves and embers drift at night, not in the black opening', async ({ page }) => {
  await ready(page, '/?p=0.5&freeze');
  const v = await visible(page);
  expect(v.leaves).toBe(true);
  expect(v.embers).toBe(true);
  await ready(page, '/?p=0.01&freeze');
  const dark = await visible(page);
  expect(dark.leaves).toBe(false);
  expect(dark.embers).toBe(false);
});

test('reduced motion: no drifting leaves or embers', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page, '/?p=0.5&freeze');
  const v = await visible(page);
  expect(v.leaves).toBe(false);
  expect(v.embers).toBe(false);
});

/** Mean relative luminance of the screen (WCAG), from a 64×36 downscale of a screenshot. */
async function meanLuminance(page: import('@playwright/test').Page): Promise<number> {
  const png = await page.screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(64, 36).getContext('2d')!;
    c.drawImage(img, 0, 0, 64, 36);
    const d = c.getImageData(0, 0, 64, 36).data;
    const lin = (v: number) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    return sum / (d.length / 4);
  }, png.toString('base64'));
}

test('a lightning flash shows but stays dim: mean luminance rises by at most 0.08', async ({ page }) => {
  await ready(page, '/?p=0.5&freeze');
  await page.evaluate(() => window.__site!.weather!.pin(0));
  await page.waitForTimeout(2500);
  const before = await meanLuminance(page);
  await page.evaluate(() => window.__site!.weather!.pin(1));
  await page.waitForTimeout(2500);
  const peak = await meanLuminance(page);
  expect((await visible(page)).bolt).toBe(true);
  console.log(`flash luminance rise: ${(peak - before).toFixed(4)} (before ${before.toFixed(4)})`);
  expect(peak - before).toBeGreaterThan(0.005);
  expect(peak - before).toBeLessThanOrEqual(0.08);
});

test('lightning waits for the night: a forced strike in the black opening does nothing', async ({ page }) => {
  await ready(page, '/?p=0.5&freeze');
  await page.evaluate(() => window.__site!.weather!.strike());
  expect(await page.evaluate(() => window.__site!.weather!.strikes())).toBe(1);
  await ready(page, '/?p=0.02&freeze');
  await page.evaluate(() => window.__site!.weather!.strike());
  expect(await page.evaluate(() => window.__site!.weather!.strikes())).toBe(0);
  expect(await page.evaluate(() => window.__site!.weather!.flash())).toBe(0);
});

test('reduced motion: a forced strike does nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page, '/?p=0.5');
  await page.evaluate(() => window.__site!.weather!.strike());
  expect(await page.evaluate(() => window.__site!.weather!.strikes())).toBe(0);
  expect(await page.evaluate(() => window.__site!.weather!.flash())).toBe(0);
});
