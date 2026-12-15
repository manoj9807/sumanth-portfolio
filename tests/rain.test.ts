import { expect, test } from '@playwright/test';
import { dropY, RAIN } from '../src/scene/rain';

test('drops fall and wrap inside the box', () => {
  expect(dropY(9, 0.5, 9, 10)).toBeCloseTo(4.5, 6);
  for (let t = 0; t <= 100; t += 0.37) {
    const y = dropY(3.2, t, RAIN.speed, RAIN.box[1]);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(RAIN.box[1]);
  }
});
