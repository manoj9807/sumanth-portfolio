import { expect, test } from '@playwright/test';
import { Box3, Vector3 } from 'three';
import { createBamboo, groveRise } from '../src/scene/bamboo';

test('a cut stalk slides off, falls along the cut and comes to rest on the ground', () => {
  const b = createBamboo({ position: new Vector3(1, 0, 1), height: 2.2, cutHeight: 1.1, cutTiltDeg: 25, seed: 1 });
  expect(b.state).toBe('standing');
  const start = b.top.position.clone();
  b.cut(new Vector3(1, 0, 0));
  b.cut(new Vector3(-1, 0, 0)); // second call is a no-op
  expect(b.state).toBe('cut');
  for (let i = 0; i < 600; i++) b.update(1 / 60);
  b.group.updateMatrixWorld(true);
  expect(new Box3().setFromObject(b.top).min.y).toBeGreaterThanOrEqual(-0.001);
  expect(b.top.position.distanceTo(start)).toBeGreaterThan(0.2);
  expect(b.top.position.x).toBeGreaterThan(start.x); // fell along the first cut direction
});

test('the grove sprouts in the bamboo beat, sinks in the bow, and a sunk stalk regrows', () => {
  expect(groveRise('cut', 0.9)).toBe(0);
  expect(groveRise('bamboo', 0)).toBe(0);
  expect(groveRise('bamboo', 0.5)).toBe(1);
  expect(groveRise('bow', 0.5)).toBe(0);
  const b = createBamboo({ position: new Vector3(0, 0, 1.6), height: 2.2, cutHeight: 1.1, cutTiltDeg: 25, seed: 2 });
  const start = b.top.position.clone();
  b.cut(new Vector3(1, 0, 0));
  for (let i = 0; i < 120; i++) b.update(1 / 60);
  b.setRise(0.5);
  expect(b.state).toBe('cut'); // only a fully sunk stalk regrows
  expect(b.group.visible).toBe(true);
  b.setRise(0);
  expect(b.group.visible).toBe(false);
  expect(b.state).toBe('standing');
  expect(b.top.position.distanceTo(start)).toBe(0);
});
