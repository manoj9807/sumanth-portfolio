import { expect, test } from '@playwright/test';
import { profile } from '../src/content';
import { ready, toProgress } from './helpers';

test.beforeEach(async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.74);
  await expect(page.locator('[data-bamboo=projects]')).toBeVisible();
});

test('slicing a bamboo opens its card; Escape closes it', async ({ page }) => {
  await page.click('[data-bamboo=projects]');
  const card = page.locator('[data-card=projects]');
  await expect(card).toHaveAttribute('aria-hidden', 'false', { timeout: 4_000 });
  await expect(card).toContainText(profile.projects[0].title);
  await expect(card.locator('h2')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('aria-hidden', 'true');
});

test('extra clicks mid-slash are ignored', async ({ page }) => {
  // One task, so all three land inside the 1 s slash: page.click alone takes ~1 s per click under
  // software rendering (it waits for the label to be stable across frames).
  await page.evaluate(() => {
    for (const id of ['experience', 'experience', 'contact']) document.querySelector<HTMLElement>(`[data-bamboo=${id}]`)!.click();
  });
  await page.waitForTimeout(2000);
  await expect(page.locator('[data-card][aria-hidden=false]')).toHaveCount(1);
  await expect(page.locator('[data-card=experience]')).toHaveAttribute('aria-hidden', 'false');
});

test('one card at a time, close button works, and scrolling away closes it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.click('[data-bamboo=contact]');
  await expect(page.locator('[data-card=contact]')).toHaveAttribute('aria-hidden', 'false', { timeout: 4_000 });
  await expect(page.locator('[data-card=contact]')).toContainText(profile.contact.email);
  await page.locator('[data-card=contact] .card-close').click();
  await expect(page.locator('[data-card][aria-hidden=false]')).toHaveCount(0);
  await page.waitForTimeout(1200); // let the slash finish
  await page.click('[data-bamboo=projects]');
  await expect(page.locator('[data-card=projects]')).toHaveAttribute('aria-hidden', 'false', { timeout: 4_000 });
  await toProgress(page, 0.95);
  await expect(page.locator('[data-card][aria-hidden=false]')).toHaveCount(0);
  await expect(page.locator('[data-bamboo=projects]')).toBeHidden();
  expect(errors).toEqual([]);
});
