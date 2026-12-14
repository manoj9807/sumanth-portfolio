import { expect, test } from '@playwright/test';

// Post-processing must not shift the paper colour (#F4F1EA = 244, 241, 234).
test('the background is exactly the paper colour', async ({ page }) => {
  await page.goto('/?p=0.5');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const png = await page.screenshot({ clip: { x: 4, y: 4, width: 1, height: 1 } });
  const rgb = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(1, 1).getContext('2d')!;
    c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png.toString('base64'));
  [244, 241, 234].forEach((v, i) => expect(Math.abs(rgb[i] - v)).toBeLessThanOrEqual(2));
});
