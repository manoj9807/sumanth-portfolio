import { expect, test } from '@playwright/test';

// Measured through the read-only site hook.
test('samurai is squared to +Z and centred on the pelvis', async ({ page }) => {
  await page.goto('/?freeze');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const m = await page.evaluate(() => window.__site!.probe!());
  expect(Math.abs(m.pelvis[0])).toBeLessThan(0.01);
  expect(Math.abs(m.pelvis[2])).toBeLessThan(0.01);
  // hips line (right thigh → left thigh) along +X: no Z component
  expect(Math.abs(m.hips[2])).toBeLessThan(0.01);
  expect(m.hips[0]).toBeGreaterThan(0);
  expect(m.minY).toBeGreaterThanOrEqual(-0.01);
  expect(m.minY).toBeLessThan(0.02);
});
