import type { Page } from '@playwright/test';

/**
 * Scrolls to progress p (0..1) and waits for the eased timeline to settle. The tests render in software (no GPU),
 * about one frame a second, and the easing needs a dozen frames to cross most of the film: hence the long wait.
 */
export async function toProgress(page: Page, p: number): Promise<void> {
  await page.evaluate((q) => window.scrollTo(0, q * (document.documentElement.scrollHeight - window.innerHeight)), p);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 30_000 });
}

/** Loads the page and waits until the scene runs and the intro has finished (scroll unlocked). */
export async function ready(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__site?.ready && !document.querySelector('#intro'), null, { timeout: 30_000 });
}
