import { expect, test } from '@playwright/test';
import { ready, toProgress } from './helpers';

test('name panel shows during the draw beat', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.26);
  await expect(page.locator('[data-panel=name]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-panel=name]')).toBeVisible();
});

test('jumping to the end and back leaves only the right panel', async ({ page }) => {
  await ready(page);
  await toProgress(page, 1);
  await toProgress(page, 0.26);
  await expect(page.locator('[data-panel][aria-hidden=false]')).toHaveCount(1);
  await expect(page.locator('[data-panel=name]')).toHaveAttribute('aria-hidden', 'false');
});

test('without WebGL the page is a readable document', async ({ page }) => {
  await page.addInitScript(() => {
    const g = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) {
      return /webgl/.test(t) ? null : (g as (...x: unknown[]) => unknown).call(this, t, ...a);
    } as typeof g;
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/no-webgl/);
  await expect(page.locator('[data-panel][aria-hidden=false]')).toHaveCount(4);
});
