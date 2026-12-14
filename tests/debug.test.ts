import { expect, test } from '@playwright/test';
import { readDebugParams } from '../src/debug';

test('parses progress, freeze and pose', () => {
  expect(readDebugParams('?p=0.42&freeze')).toEqual({ p: 0.42, freeze: true, pose: null, cam: null, tweak: null });
  expect(readDebugParams('?pose=guard').pose).toBe('guard');
});

test('clamps progress into [0, 1] and ignores garbage', () => {
  expect(readDebugParams('?p=7').p).toBe(1);
  expect(readDebugParams('?p=-3').p).toBe(0);
  expect(readDebugParams('?p=abc').p).toBeNull();
});

test('empty query gives defaults', () => {
  expect(readDebugParams('')).toEqual({ p: null, freeze: false, pose: null, cam: null, tweak: null });
});

test('debug camera takes six numbers: position then target', () => {
  expect(readDebugParams('?cam=3,1.2,0,0,1,0').cam).toEqual({ position: [3, 1.2, 0], target: [0, 1, 0] });
  expect(readDebugParams('?cam=1,2,3').cam).toBeNull();
  expect(readDebugParams('?cam=a,b,c,d,e,f').cam).toBeNull();
});

test('tweak takes a JSON object of pose overrides', () => {
  expect(readDebugParams('?tweak=' + encodeURIComponent('{"draw":0.5,"bones":{"head":[0,10,0]}}')).tweak).toEqual({
    draw: 0.5,
    bones: { head: [0, 10, 0] },
  });
  expect(readDebugParams('?tweak=not-json').tweak).toBeNull();
  expect(readDebugParams('?tweak=[1,2]').tweak).toBeNull();
});
