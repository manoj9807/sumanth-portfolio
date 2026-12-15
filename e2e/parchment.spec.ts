import { expect, test, type Page } from '@playwright/test';
import { STOPS, type StopId } from '../src/timeline/stops';
import { ready } from './helpers';

/** Each panel and the stop where it is fully open. */
const PANEL_AT: [string, StopId][] = [
  ['name', 'name'],
  ['about', 'about'],
  ['skills', 'skills'],
  ['outro', 'end'],
];
const stopP = (id: StopId) => STOPS.find((s) => s.id === id)!.p;

async function openAt(page: Page, p: number): Promise<void> {
  await ready(page, `/?p=${p}`);
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 15_000 });
}

test('panel text is dark ink on parchment with at least 4.5:1 contrast', async ({ page }) => {
  for (const [panel, stop] of PANEL_AT) {
    await openAt(page, stopP(stop));
    const node = page.locator(`[data-panel=${panel}]`);
    await expect(node).toHaveAttribute('aria-hidden', 'false');
    const ratio = await node.evaluate((el) => {
      const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) =>
        [r, g, b]
          .map((v) => v / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const probe = document.createElement('span');
      probe.style.color = 'var(--parch)';
      el.append(probe);
      const paper = rgb(getComputedStyle(probe).color);
      probe.remove();
      const text = el.querySelector('p, dd')!;
      const ink = rgb(getComputedStyle(text).color);
      const [a, b] = [lum(paper), lum(ink)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    expect(ratio, `${panel} text contrast`).toBeGreaterThanOrEqual(4.5);
  }
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
]) {
  test(`parchment never covers him at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const report: string[] = [];
    for (const [panel, stop] of PANEL_AT) {
      await openAt(page, stopP(stop));
      const share = await page.evaluate((id) => {
        const paper = document.querySelector(`[data-panel=${id}] .paper`)!.getBoundingClientRect();
        const f = window.__site!.figureBox!();
        // A real figure on screen, not an empty or degenerate box.
        if (!(f.right - f.left > 40 && f.bottom - f.top > 150)) throw new Error(`figure box looks wrong: ${JSON.stringify(f)}`);
        const w = Math.max(0, Math.min(paper.right, f.right) - Math.max(paper.left, f.left));
        const h = Math.max(0, Math.min(paper.bottom, f.bottom) - Math.max(paper.top, f.top));
        return (w * h) / ((f.right - f.left) * (f.bottom - f.top));
      }, panel);
      report.push(`${panel}: ${(share * 100).toFixed(1)}%`);
    }
    console.log(`overlap ${viewport.width}x${viewport.height}: ${report.join(', ')}`);
    for (const line of report) expect(parseFloat(line.split(': ')[1]), line).toBeLessThanOrEqual(10);
  });
}

test('a cut stalk’s card unrolls all the way, and rolls up when closed', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 0.74 * (document.documentElement.scrollHeight - window.innerHeight)));
  await page.waitForFunction(() => window.__site?.settled(), null, { timeout: 30_000 });
  await page.click('[data-bamboo=projects]');
  const card = page.locator('[data-card=projects]');
  await expect(card).toHaveAttribute('aria-hidden', 'false', { timeout: 4_000 });
  const unrolled = () => card.evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--v')));
  await expect.poll(unrolled, { timeout: 10_000 }).toBe(1);
  const paper = await card.locator('.paper').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { h: r.height, clip: getComputedStyle(el).clipPath };
  });
  expect(paper.h).toBeGreaterThan(200);
  // Nothing clipped: every inset is zero (Chrome writes a zero bottom inset as 0%).
  expect(paper.clip.replace(/\b0%/g, '0px')).toMatch(/^inset\(0px( 0px)*\)$/);
  await page.keyboard.press('Escape');
  await expect.poll(unrolled, { timeout: 10_000 }).toBe(0);
});

// Review finding: on tablets and short screens a tall side scroll was cut off with no way to read the rest.
for (const viewport of [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 1280, height: 590 },
]) {
  test(`every side scroll fits the screen, readable and reachable, at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const [panel, stop] of PANEL_AT.filter(([id]) => id !== 'outro')) {
      await openAt(page, stopP(stop));
      const m = await page.evaluate((id) => {
        const paper = document.querySelector<HTMLElement>(`[data-panel=${id}] .paper`)!;
        const r = paper.getBoundingClientRect();
        const cs = getComputedStyle(paper);
        const text = paper.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return { top: r.top, bottom: r.bottom, h: innerHeight, text, overflows: paper.scrollHeight > paper.clientHeight + 1, scrolls: /auto|scroll/.test(cs.overflowY) };
      }, panel);
      const where = `${panel} at ${viewport.width}×${viewport.height}: ${JSON.stringify(m)}`;
      expect(m.top, where).toBeGreaterThanOrEqual(-1);
      expect(m.bottom, where).toBeLessThanOrEqual(m.h + 1);
      expect(m.text, where).toBeGreaterThanOrEqual(220);
      if (m.overflows) expect(m.scrolls, where).toBe(true);
    }
  });
}
