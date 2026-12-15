import { expect, test } from '@playwright/test';
import { INTRO_MS, INTRO_TOTAL, introFrame } from '../src/intro/introFrame';

const impact = INTRO_MS.windup + INTRO_MS.sweep;
const splitStart = impact + INTRO_MS.hold;

test('the black stays whole until the cut has landed, then opens all the way', () => {
  expect(introFrame(0).open).toBe(0);
  expect(introFrame(splitStart - 1).open).toBe(0);
  expect(introFrame(splitStart + INTRO_MS.split / 2).open).toBeGreaterThan(0);
  expect(introFrame(INTRO_TOTAL).open).toBe(1);
  expect(introFrame(INTRO_TOTAL).phase).toBe('done');
  expect(introFrame(INTRO_TOTAL - 1).phase).toBe('split');
});

test('the blade crosses the whole screen in the sweep and never goes back', () => {
  expect(introFrame(INTRO_MS.windup).head).toBe(0);
  expect(introFrame(impact).head).toBe(1);
  let last = -1;
  for (let ms = 0; ms <= INTRO_TOTAL; ms += 7) {
    const f = introFrame(ms);
    expect(f.head).toBeGreaterThanOrEqual(last);
    expect(f.tail).toBeLessThanOrEqual(f.head);
    last = f.head;
  }
});

test('the impact flashes and shakes, and both settle before the reveal ends', () => {
  expect(introFrame(impact - 20).shake).toEqual([0, 0]);
  expect(introFrame(impact).flash).toBe(1);
  const [dx, dy] = introFrame(impact + 30).shake;
  expect(Math.hypot(dx, dy)).toBeGreaterThan(2);
  expect(introFrame(INTRO_TOTAL).shake).toEqual([0, 0]);
  expect(introFrame(INTRO_TOTAL).flash).toBe(0);
});

test('the cut plays in slow motion, but is still over in a few seconds', () => {
  // The blade takes well over half a second to cross the screen…
  expect(INTRO_MS.sweep).toBeGreaterThanOrEqual(600);
  expect(INTRO_TOTAL).toBeGreaterThanOrEqual(2800);
  // …and the whole cut stays short: it plays on every visit while the scroll is held.
  expect(INTRO_TOTAL).toBeLessThanOrEqual(3500);
});
