import { Object3D, Vector3 } from 'three';
import { expect, test } from '@playwright/test';
import { solveTwoBoneIK } from '../src/rig/ik';

/** root → upper (at origin, 1 long along -X) → lower (1 long) → end */
function arm() {
  const root = new Object3D();
  const upper = new Object3D();
  const lower = new Object3D();
  const end = new Object3D();
  root.add(upper);
  upper.add(lower);
  lower.add(end);
  lower.position.set(-1, 0, 0);
  end.position.set(-1, 0, 0);
  root.updateMatrixWorld(true);
  return { root, upper, lower, end };
}
const world = (o: Object3D) => o.getWorldPosition(new Vector3());

test('places the end exactly on a reachable target', () => {
  const { upper, lower, end } = arm();
  const target = new Vector3(-1.2, -1, 0.3);
  solveTwoBoneIK(upper, lower, end, target, new Vector3(0, 0, -1));
  expect(world(end).distanceTo(target)).toBeLessThan(1e-4);
});

test('keeps bone lengths', () => {
  const { upper, lower, end } = arm();
  solveTwoBoneIK(upper, lower, end, new Vector3(-0.5, -1.2, 0.4), new Vector3(0, 0, -1));
  expect(world(lower).distanceTo(world(upper))).toBeCloseTo(1, 5);
  expect(world(end).distanceTo(world(lower))).toBeCloseTo(1, 5);
});

test('reaches straight toward an unreachable target', () => {
  const { upper, lower, end } = arm();
  const target = new Vector3(0, -3, 0);
  solveTwoBoneIK(upper, lower, end, target, new Vector3(0, 0, -1));
  const dir = world(end).sub(world(upper)).normalize();
  expect(dir.angleTo(target.clone().normalize())).toBeLessThan(1e-3);
  expect(world(end).length()).toBeGreaterThan(1.99);
});

test('bends the elbow toward the pole', () => {
  const { upper, lower, end } = arm();
  const target = new Vector3(-1, -1, 0);
  const pole = new Vector3(0, 0, -5);
  solveTwoBoneIK(upper, lower, end, target, pole);
  const k = target.clone().normalize();
  const elbow = world(lower);
  const off = elbow.clone().sub(k.clone().multiplyScalar(elbow.dot(k)));
  expect(off.dot(pole)).toBeGreaterThan(0);
});
