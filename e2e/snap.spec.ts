import { expect, test } from '@playwright/test';
import { STOPS } from '../src/timeline/stops';
import { ready, toProgress } from './helpers';

const SKILLS = STOPS.find((s) => s.id === 'skills')!.p;

test('the scroll is about 16 screens long', async ({ page }) => {
  await ready(page);
  const screens = await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
  expect(screens).toBeGreaterThan(15.9);
  expect(screens).toBeLessThan(16.1);
});

test('stopping near a parchment glides it fully open', async ({ page }) => {
  await ready(page);
  // A programmatic scroll near a stop stays put: only the visitor's own scrolling snaps.
  await toProgress(page, SKILLS - 0.02);
  await page.waitForTimeout(1000);
  expect(Math.abs((await page.evaluate(() => window.__site!.progress())) - (SKILLS - 0.02))).toBeLessThan(0.002);

  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => page.evaluate(() => window.__site!.progress()), { timeout: 30_000 }).toBeCloseTo(SKILLS, 2);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 30_000 });
  expect(Math.abs((await page.evaluate(() => window.__site!.progress())) - SKILLS)).toBeLessThan(0.002);
  await expect(page.locator('[data-panel=skills]')).toHaveAttribute('aria-hidden', 'false');
});

test('no snap while a pinned progress is shown (?p=)', async ({ page }) => {
  await page.goto(`/?p=${SKILLS - 0.02}`);
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(1500);
  expect(Math.abs((await page.evaluate(() => window.__site!.progress())) - (SKILLS - 0.02))).toBeLessThan(0.002);
});
