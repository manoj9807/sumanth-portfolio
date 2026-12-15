import { expect, test } from '@playwright/test';
import { profile } from '../src/content';
import { ready } from './helpers';

// Real-browser replacement for the plan's jsdom panel test.
test('panels carry the profile and hide what is off-beat', async ({ page }) => {
  await ready(page, '/?p=0.26');
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 15_000 });
  await expect(page.locator('[data-panel=name]')).toContainText(profile.name);
  await expect(page.locator('[data-panel=name]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-panel=about]')).toHaveAttribute('aria-hidden', 'true');
});

// The owner asked for the model credit to be removed from the site entirely (2026-12-15).
test('the page carries no model credit or Credits control', async ({ page }) => {
  await ready(page, '/?p=1');
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 15_000 });
  await expect(page.locator('body')).not.toContainText('Mikhail_Kozyrev');
  await expect(page.locator('body')).not.toContainText('This work is based on');
  await expect(page.locator('summary', { hasText: 'Credits' })).toHaveCount(0);
});
