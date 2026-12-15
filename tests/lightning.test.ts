import { expect, test } from '@playwright/test';
import { seeded } from '../src/scene/electricity';
import { boltPlacement } from '../src/scene/lightning';

test('bolts strike inside the shot, far behind the grove', () => {
  const yaw = 0.3;
  const hfov = 1.0;
  for (let s = 1; s <= 50; s++) {
    const { from, to } = boltPlacement(yaw, hfov, seeded(s));
    // Horizontal offsets are from the camera; heights are in the world.
    const heading = Math.atan2(from.x, from.z);
    expect(Math.abs(heading - yaw)).toBeLessThanOrEqual(0.35 * hfov + 1e-9);
    expect(Math.abs(Math.hypot(from.x, from.z) - 28)).toBeLessThanOrEqual(0.5);
    expect(from.y).toBeGreaterThanOrEqual(11);
    expect(from.y).toBeLessThanOrEqual(15);
    expect(to.y).toBeGreaterThanOrEqual(1);
    expect(to.y).toBeLessThanOrEqual(3);
  }
});
