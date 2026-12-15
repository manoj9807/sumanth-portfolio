import { expect, test } from '@playwright/test';

test('one glowing eye, on his real (right) eye, and nothing added over the band', async ({ page }) => {
  await page.goto('/?freeze&frame=0');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const { head, eye, eyeParts } = await page.evaluate(() => window.__site!.probe!());
  // Character space: +X is his left, +Z forward. His right eye: right of centre, on the front of the face.
  expect(eye[0] - head[0]).toBeLessThan(-0.015);
  expect(eye[0] - head[0]).toBeGreaterThan(-0.045);
  expect(eye[2] - head[2]).toBeGreaterThan(0.06);
  expect(eye[1] - head[1]).toBeGreaterThan(0.015);
  expect(eye[1] - head[1]).toBeLessThan(0.05);
  expect(eyeParts).toEqual(['eye']); // no patch: the model's own band already covers his left eye
});
