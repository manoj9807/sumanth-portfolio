import { expect, test } from '@playwright/test';
import { readDebugParams } from '../src/debug';

test('parses progress, freeze and frame', () => {
  expect(readDebugParams('?p=0.42&freeze')).toEqual({ p: 0.42, freeze: true, frame: null, cam: null, studio: false });
  expect(readDebugParams('?frame=96').frame).toBe(96);
  expect(readDebugParams('?frame=314.5').frame).toBe(314.5);
});

test('a pinned frame must lie in the baked film', () => {
  expect(readDebugParams('?frame=0').frame).toBe(0);
  expect(readDebugParams('?frame=330').frame).toBe(330);
  expect(readDebugParams('?frame=-1').frame).toBeNull();
  expect(readDebugParams('?frame=331').frame).toBeNull();
  expect(readDebugParams('?frame=guard').frame).toBeNull();
  expect(readDebugParams('?frame=').frame).toBeNull();
});

test('clamps progress into [0, 1] and ignores garbage', () => {
  expect(readDebugParams('?p=7').p).toBe(1);
  expect(readDebugParams('?p=-3').p).toBe(0);
  expect(readDebugParams('?p=abc').p).toBeNull();
});

test('empty query gives defaults', () => {
  expect(readDebugParams('')).toEqual({ p: null, freeze: false, frame: null, cam: null, studio: false });
});

test('debug camera takes six numbers: position then target', () => {
  expect(readDebugParams('?cam=3,1.2,0,0,1,0').cam).toEqual({ position: [3, 1.2, 0], target: [0, 1, 0] });
  expect(readDebugParams('?cam=1,2,3').cam).toBeNull();
  expect(readDebugParams('?cam=a,b,c,d,e,f').cam).toBeNull();
});

test('studio lighting is an authoring flag', () => {
  expect(readDebugParams('?frame=96&studio').studio).toBe(true);
  expect(readDebugParams('?frame=96').studio).toBe(false);
});
