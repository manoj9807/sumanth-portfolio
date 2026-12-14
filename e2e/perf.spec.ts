import { expect, test } from '@playwright/test';
import { ready, toProgress } from './helpers';

test('the busiest shot (the grove) stays inside the draw-call and triangle budget', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.74);
  const stats = await page.evaluate(() => window.__site!.stats());
  expect(stats.calls).toBeGreaterThan(0);
  expect(stats.calls).toBeLessThan(150);
  expect(stats.triangles).toBeLessThan(150_000);
});
