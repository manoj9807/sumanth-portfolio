import { expect, test } from '@playwright/test';
import { activeChapter } from '../src/ui/chapters';
import { STOPS } from '../src/timeline/stops';

test('activeChapter picks the stop you have reached', () => {
  expect(activeChapter(0, STOPS)).toBe(0);
  expect(activeChapter(STOPS[3].p, STOPS)).toBe(3);
  // Just short of a stop (within the settle tolerance) counts as there.
  expect(activeChapter(STOPS[3].p - 0.001, STOPS)).toBe(3);
  expect(activeChapter((STOPS[3].p + STOPS[4].p) / 2, STOPS)).toBe(3);
  expect(activeChapter(1, STOPS)).toBe(5);
});
