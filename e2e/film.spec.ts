import { expect, test, type Page } from '@playwright/test';
import type { FilmReport } from '../src/rig/filmReport';

/**
 * How deep an arm may sit in the body (metres): where sleeve seams and the armpit fold meet the kimono the model
 * itself overlaps by a couple of centimetres; past 4 cm the arm is visibly inside him.
 */
const ARM_IN_BODY = 0.04;
/** Closest the blade may come to any part of him (m): nearer, and it cuts through cloth or armour. */
const BLADE_CLEARANCE = 0.01;
/**
 * Furthest a hand's centre may sit from the handle's axis while gripping it (m): the handle's radius (~3 cm) plus
 * the palm; further, and the hand is beside the handle, not round it.
 */
const GRIP_GAP = 0.04;
/** The slash's held poses (ready, windup, mid, end, ready): the frames between play past in a blink. */
const SLASH_HELD = [300, 308, 314, 319, 330];
/** Frames where he holds the sword in both hands: the guard to the bamboo, and the whole slash. */
const TWO_HANDED = (f: number) => (f >= 80 && f <= 200) || f >= 300;

type Row = [number, FilmReport];

async function film(page: Page): Promise<Row[]> {
  await page.goto('/?freeze&frame=0');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  return page.evaluate(() => {
    const out: [number, FilmReport][] = [];
    for (let f = 0; f <= 330; f++) if (f <= 240 || f >= 300) out.push([f, window.__site!.filmReport!(f)]);
    return out;
  });
}

test.describe('the baked film', () => {
  test.describe.configure({ timeout: 300_000 });
  let rows: Row[] = [];
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    rows = await film(page);
    await page.close();
  });

  test('no frame puts an arm, the handle or the blade into him', () => {
    const bad = rows.filter(([, q]) => Math.max(...q.armInBody) >= ARM_IN_BODY || q.handleInBody >= 0 || q.bladeClearance <= BLADE_CLEARANCE);
    expect(bad.map(([f, q]) => `${f}: arm ${q.armInBody.map((x) => x.toFixed(3))} handle ${q.handleInBody.toFixed(3)} blade ${q.bladeClearance.toFixed(3)}`)).toEqual([]);
  });

  test('elbows bend the way elbows do: down or out, never across his chest or up, never past 150°', () => {
    const bad = rows.filter(([, q]) =>
      [0, 1].some((i) => {
        const across = q.elbowDir[i][0] * (i === 0 ? -1 : 1); // toward the other side of his body
        return q.elbowBend[i] > 150 || (q.elbowBend[i] >= 10 && (across > 0.5 || q.elbowDir[i][1] > 0.6));
      }),
    );
    expect(bad.map(([f, q]) => `${f}: bend ${q.elbowBend.map((x) => x.toFixed(0))} dir ${JSON.stringify(q.elbowDir)}`)).toEqual([]);
  });

  test('his face stays in view: no arm across it, and the blade only sweeps past (never two frames running)', () => {
    const seen = rows.filter(([f]) => f <= 240 || SLASH_HELD.includes(f));
    expect(seen.filter(([, q]) => q.faceArms > 0).map(([f, q]) => `${f}: ${q.faceArms}`)).toEqual([]);
    const blade = new Set(seen.filter(([, q]) => q.faceBlade > 0).map(([f]) => f));
    expect([...blade].filter((f) => blade.has(f + 1)), 'the blade rests in front of his face').toEqual([]);
    for (const f of SLASH_HELD) expect(blade.has(f), `blade across his face in held slash frame ${f}`).toBe(false);
  });

  test('eyes on the opponent: his face points where his body faces in every frame (the idle turns it 40° away)', () => {
    const bad = rows.filter(([, q]) => Math.abs(q.faceYaw) >= 3);
    expect(bad.map(([f, q]) => `${f}: ${q.faceYaw.toFixed(1)}°`)).toEqual([]);
  });

  test('both hands stay round the handle while he holds the sword in two hands', () => {
    const bad = rows.filter(([f, q]) => TWO_HANDED(f) && Math.max(...q.gripGap) >= GRIP_GAP);
    expect(bad.map(([f, q]) => `${f}: ${q.gripGap.map((x) => x.toFixed(3))}`)).toEqual([]);
  });

  test('the sword points up: in the guard, upright in hasso, still up when ready', () => {
    const at = (f: number) => rows.find(([g]) => g === f)![1];
    expect(at(96).bladeUp, 'guard').toBeGreaterThan(0.3);
    expect(at(126).bladeUp, 'hasso').toBeGreaterThan(0.85);
    expect(at(180).bladeUp, 'ready').toBeGreaterThan(0.15);
    expect(at(308).bladeUp, 'slash windup (hasso)').toBeGreaterThan(0.85);
  });
});

test('he bows at the end: head well forward and down from where he stood', async ({ page }) => {
  await page.goto('/?freeze&frame=0');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  const [stand, bow] = await page.evaluate(() => {
    window.__site!.filmReport!(0);
    const a = window.__site!.probe!().head;
    window.__site!.filmReport!(240);
    return [a, window.__site!.probe!().head];
  });
  // Character space, metres: +Y up, +Z forward.
  expect(bow[2] - stand[2], 'head forward').toBeGreaterThan(0.3);
  expect(stand[1] - bow[1], 'head down').toBeGreaterThan(0.1);
});
