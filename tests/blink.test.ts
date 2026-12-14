import { expect, test } from '@playwright/test';
import { blinkAmount } from '../src/scene/eyes';

test('blinks are brief, regular-ish and deterministic', () => {
  const ts = Array.from({ length: 6000 }, (_, i) => i / 100); // 60 s at 10 ms
  const v = ts.map((t) => blinkAmount(t, 7));
  expect(v.every((x) => x >= 0 && x <= 1)).toBe(true);
  // Closed spans: v > 0.5.
  const spans: { start: number; end: number }[] = [];
  v.forEach((x, i) => {
    if (x > 0.5 && (i === 0 || v[i - 1] <= 0.5)) spans.push({ start: ts[i], end: ts[i] });
    if (x > 0.5) spans.at(-1)!.end = ts[i];
  });
  expect(spans.length).toBeGreaterThan(8);
  expect(spans[0].start).toBeLessThanOrEqual(6);
  for (const s of spans) expect(s.end - s.start).toBeLessThanOrEqual(0.2);
  for (let i = 1; i < spans.length; i++) expect(spans[i].start - spans[i - 1].start).toBeLessThanOrEqual(6);
  expect(blinkAmount(12.34, 7)).toBe(blinkAmount(12.34, 7));
});
