import type { Page } from '@playwright/test';

/** Scrolls to progress p (0..1) and waits for the eased timeline to settle. */
export async function toProgress(page: Page, p: number): Promise<void> {
  await page.evaluate((q) => window.scrollTo(0, q * (document.documentElement.scrollHeight - window.innerHeight)), p);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 15_000 });
}

export async function ready(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
}
