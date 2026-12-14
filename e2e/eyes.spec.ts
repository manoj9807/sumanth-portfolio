import { expect, test } from '@playwright/test';

test('one glowing eye and a patch, both on the front of his face', async ({ page }) => {
  await page.goto('/?freeze&pose=rest');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const { head, eye, patch } = await page.evaluate(() => window.__site!.probe!());
  const mid = [(eye[0] + patch[0]) / 2 - head[0], (eye[2] + patch[2]) / 2 - head[2]];
  // Straight ahead of the head (character space: +Z forward), not round on a temple.
  expect(Math.abs((Math.atan2(mid[0], mid[1]) * 180) / Math.PI)).toBeLessThan(8);
  expect(mid[1]).toBeGreaterThan(0.06);
  // The eye on his left (+X), the patch on his right, an eye-width apart, level with each other.
  expect(eye[0] - head[0]).toBeGreaterThan(0.02);
  expect(patch[0] - head[0]).toBeLessThan(-0.02);
  expect(Math.abs(eye[1] - patch[1])).toBeLessThan(0.01);
});
