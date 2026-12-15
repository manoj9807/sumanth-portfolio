import { expect, test } from '@playwright/test';
import { createSlashAction } from '../src/rig/slashAction';

test('a slash runs windup → impact → follow-through, cuts once, and ignores clicks while busy', () => {
  const a = createSlashAction();
  const cuts: number[] = [];
  a.onCut((i) => cuts.push(i));
  expect(a.start(0, 10, 30)).toBe(true);
  expect(a.start(1, 10.1, -30)).toBe(false);
  expect(a.sample(10)).toMatchObject({ weight: 0, step: 0 });
  expect(a.sample(10.2)).toMatchObject({ from: 'ready', to: 'slashWindup', weight: 1, yawDeg: 30 });
  expect(a.sample(10.28)).toMatchObject({ from: 'slashWindup', to: 'slashMid' });
  expect(a.sample(10.34)).toMatchObject({ from: 'slashMid', to: 'slashEnd' });
  expect(a.sample(10.31)!.step).toBe(1);
  expect(a.sample(10.5)!.elapsed).toBeCloseTo(0.5, 9); // he has lunged all the way in when the blade meets the stalk
  for (let t = 10.3; t < 10.9; t += 0.01) a.sample(t);
  expect(cuts).toEqual([0]);
  expect(a.sample(10.82)!.weight).toBeLessThan(1);
  expect(a.sample(11.03)).toBeNull();
  expect(a.start(1, 11.1, -30)).toBe(true);
});

test('a frame gap that skips the whole strike still delivers the cut (slow device, backgrounded tab)', () => {
  const a = createSlashAction();
  const cuts: number[] = [];
  a.onCut((i) => cuts.push(i));
  a.start(2, 10, 60);
  a.sample(10.1);
  expect(a.sample(11.5)).toBeNull();
  expect(cuts).toEqual([2]);
});
