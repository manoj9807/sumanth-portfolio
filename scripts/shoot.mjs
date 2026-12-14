// Screenshots for tuning poses and camera: node scripts/shoot.mjs <outDir> name=/path?query ... [--size=1280x720] [--wait=600] [--base=http://localhost:5173]
// Each page waits for window.__site.ready, then for the extra delay.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const outDir = args[0];
const shots = args.slice(1).filter((a) => !a.startsWith('--')).map((a) => {
  const i = a.indexOf('=');
  return { name: a.slice(0, i), path: a.slice(i + 1) };
});
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const wait = Number(opt('wait', '600'));
const base = opt('base', 'http://localhost:5173');

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.error('pageerror:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
for (const s of shots) {
  await page.goto(base + s.path);
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 60_000 });
  await page.waitForTimeout(wait);
  const file = join(outDir, `${s.name}.png`);
  await page.screenshot({ path: file });
  console.log(file);
}
await browser.close();
