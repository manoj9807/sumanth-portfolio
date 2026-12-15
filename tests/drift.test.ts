import { expect, test } from '@playwright/test';
import { type Ember, type Leaf, spawnShed, stepEmber, stepLeaf } from '../src/scene/drift';

const rand = (() => {
  let s = 42;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();

test('a leaf falls gently and respawns at the top', () => {
  const box = { y: 6, half: 4 };
  const leaf: Leaf = { p: { x: 0, y: 0.3, z: 0 }, v: { x: 0, y: 0, z: 0 }, spin: 0, age: 0 };
  let respawned = false;
  for (let i = 0; i < 100; i++) {
    const y = leaf.p.y;
    stepLeaf(leaf, 0.1, 0.4, rand, box);
    if (leaf.p.y > y + 1) respawned = true;
    expect(Math.abs(leaf.v.y)).toBeLessThanOrEqual(0.9);
    expect(leaf.p.y).toBeGreaterThanOrEqual(0);
    expect(leaf.p.y).toBeLessThanOrEqual(box.y);
    expect(Math.abs(leaf.p.x)).toBeLessThanOrEqual(box.half);
  }
  expect(respawned).toBe(true);
});

test('a cut sheds ten leaves at the cut', () => {
  const at = { x: 1, y: 1.2, z: -0.5 };
  const leaves = spawnShed(at, rand);
  expect(leaves).toHaveLength(10);
  for (const l of leaves) expect(Math.hypot(l.p.x - at.x, l.p.y - at.y, l.p.z - at.z)).toBeLessThanOrEqual(0.3);
});

test('an ember rises slowly, fades out and starts again', () => {
  const e: Ember = { p: { x: 0, y: 0.5, z: 0 }, v: { x: 0, y: 0.2, z: 0 }, life: 3, age: 0 };
  stepEmber(e, 0.1, rand);
  expect(e.v.y).toBeGreaterThanOrEqual(0.15);
  expect(e.v.y).toBeLessThanOrEqual(0.35);
  expect(e.p.y).toBeGreaterThan(0.5);
  for (let i = 0; i < 40; i++) stepEmber(e, 0.1, rand);
  expect(e.age).toBeLessThan(e.life);
});
