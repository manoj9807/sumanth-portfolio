import { expect, test } from '@playwright/test';
import { profile } from '../src/content';
import { ready } from './helpers';

// Real-browser replacement for the plan's jsdom panel test.
test('panels carry the profile, hide what is off-beat, and credit the model', async ({ page }) => {
  await ready(page, '/?p=0.26');
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 15_000 });
  await expect(page.locator('[data-panel=name]')).toContainText(profile.name);
  await expect(page.locator('[data-panel=name]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-panel=about]')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('[data-panel=outro]')).toContainText('Mikhail_Kozyrev');
  await expect(page.locator('[data-panel=outro]')).toContainText(
    'This work is based on "Samurai" (https://sketchfab.com/3d-models/samurai-abada939487c4912b790bd28a5248b6e) by Mikhail_Kozyrev (https://sketchfab.com/m_kozyrev) licensed under CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)',
  );
});
