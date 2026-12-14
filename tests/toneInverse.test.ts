import { expect, test } from '@playwright/test';
import { inverseNeutralToneMap, neutralToneMap } from '../src/scene/toneInverse';

test('inverse neutral tone mapping round-trips the paper colour', () => {
  const paper: [number, number, number] = [0.9047, 0.8796, 0.8228]; // #F4F1EA in linear sRGB
  const back = neutralToneMap(inverseNeutralToneMap(paper));
  back.forEach((c, i) => expect(Math.abs(c - paper[i])).toBeLessThan(1 / 1024));
});

test('neutral tone mapping matches three.js on known values', () => {
  // Below the compression knee only the 0.04 offset applies.
  expect(neutralToneMap([0.5, 0.4, 0.3])).toEqual([0.46, 0.36, 0.26].map((v) => expect.closeTo(v, 6)));
  // Dark colours use the quadratic offset.
  const x = 0.05;
  expect(neutralToneMap([x, x, x])[0]).toBeCloseTo(x - (x - 6.25 * x * x), 6);
});
