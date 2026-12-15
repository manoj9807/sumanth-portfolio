import { expect, test, type Page } from '@playwright/test';
import { STOPS } from '../src/timeline/stops';
import { ready, toProgress } from './helpers';

const SKILLS = STOPS.find((s) => s.id === 'skills')!.p;
const progress = (page: Page) => page.evaluate(() => window.__site!.progress());

test('the chapter bar appears after the opening and jumps to a chapter', async ({ page }) => {
  await ready(page);
  const bar = page.locator('#chapters');
  await toProgress(page, 0);
  await expect(bar).toBeHidden();
  await toProgress(page, 0.3);
  await expect(bar).toBeVisible();
  const buttons = bar.getByRole('button');
  await expect(buttons).toHaveCount(6);
  for (const b of await buttons.all()) {
    const box = (await b.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const skills = bar.getByRole('button', { name: 'Go to Skills' });
  await skills.click();
  await expect.poll(() => progress(page), { timeout: 30_000 }).toBeCloseTo(SKILLS, 2);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 30_000 });
  expect(Math.abs((await progress(page)) - SKILLS)).toBeLessThan(0.002);
  await expect(page.locator('[data-panel=skills]')).toHaveAttribute('aria-hidden', 'false');
  await expect(skills).toHaveAttribute('aria-current', 'step');
});

// Review finding: on a desktop the bar stays in the grove, so "Go to Grove" keeps the keyboard's place.
test('on a desktop, going to the grove keeps the bar and the focus on its mark', async ({ page }) => {
  await ready(page);
  await toProgress(page, 0.3);
  const grove = page.locator('#chapters').getByRole('button', { name: 'Go to Grove' });
  await grove.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => progress(page), { timeout: 30_000 }).toBeCloseTo(STOPS.find((s) => s.id === 'grove')!.p, 2);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 30_000 });
  await expect(page.locator('#chapters')).toBeVisible();
  await expect(grove).toHaveAttribute('aria-current', 'step');
  await expect(grove).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the bar steps aside in the grove, where the bamboo tags own the screen', async ({ page }) => {
    await ready(page);
    await toProgress(page, 0.3);
    await expect(page.locator('#chapters')).toBeVisible();
    await toProgress(page, STOPS.find((s) => s.id === 'grove')!.p);
    await expect(page.locator('#chapters')).toBeHidden();
    await toProgress(page, 1);
    await expect(page.locator('#chapters')).toBeVisible();
  });

  test('every chapter mark is a full-size touch target on screen, above the bottom sheets', async ({ page }) => {
    await ready(page);
    await toProgress(page, 0.3);
    const buttons = page.locator('#chapters').getByRole('button');
    await expect(buttons).toHaveCount(6);
    const boxes = await Promise.all((await buttons.all()).map(async (b) => (await b.boundingBox())!));
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(844 * 0.52);
    }
    // Neighbouring marks never overlap.
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height - 0.5);
  });
});
