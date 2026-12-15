import { expect, test } from '@playwright/test';
import { bolt, createStrikeClock, seeded, strikeEnvelope, STRIKE_MS, type Vec2 } from '../src/scene/electricity';

const OPTS = { depth: 5, sway: 0.18, branches: 3 };

/** Distance from p to the infinite line through a and b. */
function offLine(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.hypot(dx, dy);
}

test('bolt is deterministic per seed and ends exactly on its endpoints', () => {
  const from: Vec2 = [10, 400];
  const to: Vec2 = [600, 20];
  const a = bolt(seeded(3), from, to, OPTS);
  const b = bolt(seeded(3), from, to, OPTS);
  expect(a).toEqual(b);
  expect(a.main[0]).toEqual(from);
  expect(a.main.at(-1)).toEqual(to);
  expect(a.main.length).toBe(2 ** OPTS.depth + 1);
  expect(bolt(seeded(4), from, to, OPTS)).not.toEqual(a);
});

test('bolt stays within its sway envelope', () => {
  const from: Vec2 = [0, 0];
  const to: Vec2 = [300, 120];
  const length = Math.hypot(300, 120);
  for (let seed = 1; seed <= 40; seed++) {
    const { main } = bolt(seeded(seed), from, to, OPTS);
    for (const p of main) expect(offLine(p, from, to)).toBeLessThanOrEqual(OPTS.sway * length + 1e-9);
  }
});

test('forks branch off the main path', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { main, forks } = bolt(seeded(seed), [0, 0], [200, 0], OPTS);
    expect(forks.length).toBeLessThanOrEqual(OPTS.branches);
    for (const fork of forks) {
      expect(fork.length).toBeGreaterThan(1);
      expect(main.some((p) => p[0] === fork[0][0] && p[1] === fork[0][1])).toBe(true);
    }
  }
  expect(bolt(seeded(1), [0, 0], [200, 0], { ...OPTS, branches: 0 }).forks).toEqual([]);
});

test('seeded random stays in [0, 1)', () => {
  const r = seeded(11);
  for (let i = 0; i < 1000; i++) {
    const v = r();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  }
});

test('the strike envelope peaks at 1, flickers at most twice, and is dark after STRIKE_MS', () => {
  let max = 0;
  let rises = 0;
  let prev = 0;
  for (let ms = 0; ms <= STRIKE_MS + 50; ms += 5) {
    const v = strikeEnvelope(ms);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
    max = Math.max(max, v);
    if (prev < 0.5 && v >= 0.5) rises++;
    prev = v;
  }
  expect(max).toBe(1);
  expect(rises).toBeGreaterThanOrEqual(1);
  expect(rises).toBeLessThanOrEqual(2);
  expect(strikeEnvelope(STRIKE_MS)).toBe(0);
  expect(strikeEnvelope(STRIKE_MS + 100)).toBe(0);
  expect(strikeEnvelope(-1)).toBe(0);
});

test('the strike clock waits 7–15 s, fires once per tick, and never while disabled', () => {
  const clock = createStrikeClock(seeded(5));
  expect(clock.next()).toBeGreaterThanOrEqual(7);
  expect(clock.next()).toBeLessThanOrEqual(15);
  // Disabled: never fires and the wait does not run down.
  const before = clock.next();
  expect(clock.tick(600, false)).toBe(false);
  expect(clock.next()).toBe(before);
  // A huge step (a tab left in the background) fires once, not a burst, and starts a fresh wait.
  expect(clock.tick(600, true)).toBe(true);
  expect(clock.next()).toBeGreaterThanOrEqual(7);
  expect(clock.next()).toBeLessThanOrEqual(15);
  expect(clock.tick(0.016, true)).toBe(false);
  // Small steps add up to a strike: just past the wait, exactly one has fired.
  const wait = clock.next();
  let fired = 0;
  for (let t = 0; t < wait + 0.15; t += 0.1) if (clock.tick(0.1, true)) fired++;
  expect(fired).toBe(1);
});
