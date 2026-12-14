import { expect, test, type Locator, type Page } from '@playwright/test';
import { ready, toProgress } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function insideViewport(page: Page, l: Locator) {
  const box = (await l.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
  return box;
}

test('the name panel sits fully on screen on a phone', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.26);
  const name = page.locator('[data-panel=name]');
  await expect(name).toHaveAttribute('aria-hidden', 'false');
  await insideViewport(page, name);
});

test('every bamboo label is a full-size touch target on screen, and its card fits', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.74);
  for (const label of await page.locator('[data-bamboo]').all()) {
    await expect(label).toBeVisible();
    const box = await insideViewport(page, label);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.locator('[data-bamboo=contact]').tap();
  const card = page.locator('[data-card=contact]');
  await expect(card).toHaveAttribute('aria-hidden', 'false', { timeout: 4_000 });
  await page.waitForTimeout(400); // the wipe-in
  await insideViewport(page, card);
});
