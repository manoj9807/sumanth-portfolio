import { expect, test } from '@playwright/test';
import { createScroller } from '../src/timeline/scroller';

test('eases toward the target and settles', () => {
  let target = 0;
  const s = createScroller(() => target);
  expect(s.current()).toBe(0);
  target = 1;
  s.update(0);
  expect(s.current()).toBe(0);
  s.update(0.1);
  expect(s.current()).toBeGreaterThan(0);
  expect(s.current()).toBeLessThan(1);
  s.update(5);
  expect(s.current()).toBeLessThanOrEqual(1);
  expect(s.settled()).toBe(true);
});
