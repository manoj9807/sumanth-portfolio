import { expect, test } from '@playwright/test';
import { readDebugParams } from '../src/debug';

test('parses progress, freeze and pose', () => {
  expect(readDebugParams('?p=0.42&freeze')).toEqual({ p: 0.42, freeze: true, pose: null });
  expect(readDebugParams('?pose=guard').pose).toBe('guard');
});

test('clamps progress into [0, 1] and ignores garbage', () => {
  expect(readDebugParams('?p=7').p).toBe(1);
  expect(readDebugParams('?p=-3').p).toBe(0);
  expect(readDebugParams('?p=abc').p).toBeNull();
});

test('empty query gives defaults', () => {
  expect(readDebugParams('')).toEqual({ p: null, freeze: false, pose: null });
});
