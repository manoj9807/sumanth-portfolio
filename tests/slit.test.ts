import { expect, test } from '@playwright/test';
import { crackAmplitude, crackEdge, CUT_TILT, edgeYAt, scrollOpen, SLIT_OPEN_UNTIL, slitGap, slitHeight } from '../src/ui/slit';

test('the slit is an eye-high band: about a ninth of the screen, within sensible limits', () => {
  expect(slitHeight(800)).toBeCloseTo(88, 0);
  expect(slitHeight(300)).toBe(64);
  expect(slitHeight(2400)).toBe(130);
});

test('the cut parts the black into the slit, and scrolling opens it the rest of the way', () => {
  expect(slitGap(0, 0, 1280, 800)).toBe(0);
  expect(slitGap(1, 0, 1280, 800)).toBeCloseTo(slitHeight(800), 5);
  // Fully open: each half clears the screen even though the cut is tilted.
  expect(slitGap(1, 1, 1280, 800)).toBeGreaterThanOrEqual(Math.hypot(1280, 800));
});

test('scrolling opens it over the first few percent and it closes again at the top', () => {
  expect(scrollOpen(0)).toBe(0);
  expect(scrollOpen(SLIT_OPEN_UNTIL)).toBe(1);
  expect(scrollOpen(0.5)).toBe(1);
  let last = 0;
  for (let p = 0; p <= SLIT_OPEN_UNTIL; p += SLIT_OPEN_UNTIL / 20) {
    expect(scrollOpen(p)).toBeGreaterThanOrEqual(last);
    last = scrollOpen(p);
  }
});

test('the crack spans the screen and passes through the centre', () => {
  for (const [w, h] of [
    [1280, 720],
    [390, 844],
  ]) {
    const edge = crackEdge(7, w, h);
    expect(edge[0][0]).toBeLessThanOrEqual(0);
    expect(edge.at(-1)![0]).toBeGreaterThanOrEqual(w);
    for (let i = 1; i < edge.length; i++) expect(edge[i][0]).toBeGreaterThan(edge[i - 1][0]);
    expect(Math.abs(edgeYAt(edge, w / 2) - h / 2)).toBeLessThanOrEqual(0.1 * slitHeight(h));
  }
});

test('the crack is crooked but bounded, and the same seed gives the same crack', () => {
  const [w, h] = [1280, 720];
  const edge = crackEdge(7, w, h);
  // Deviation from the straight tilted cut (rising to the right by CUT_TILT).
  const line = (x: number) => h / 2 - Math.tan(CUT_TILT) * (x - w / 2);
  const dev = edge.map(([x, y]) => Math.abs(y - line(x)));
  expect(Math.max(...dev)).toBeGreaterThan(4);
  expect(Math.max(...dev)).toBeLessThanOrEqual(crackAmplitude(h) + 1e-9);
  // Near the centre (the eye) it stays calm.
  for (const [x, y] of edge) if (Math.abs(x - w / 2) <= 0.08 * w) expect(Math.abs(y - line(x))).toBeLessThanOrEqual(0.1 * slitHeight(h));
  expect(crackEdge(7, w, h)).toEqual(edge);
  expect(crackEdge(8, w, h)).not.toEqual(edge);
});
