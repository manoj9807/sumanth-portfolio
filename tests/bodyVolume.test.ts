import { expect, test } from '@playwright/test';
import { Bone, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { buildSlices, convexHull, hullDepth, sampleLimb, stackDepth, stackInside, type BodyVolume } from '../src/rig/bodyVolume';

const square: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

test('the convex hull keeps the outline and drops points inside it, counter-clockwise', () => {
  const hull = convexHull([[0, 0], [0.5, 0.2], ...square, [-0.3, 0.9], [1, 0]]);
  expect(hull).toHaveLength(4);
  expect(new Set(hull.map((p) => p.join()))).toEqual(new Set(square.map((p) => p.join())));
  // Counter-clockwise: positive signed area.
  let area = 0;
  for (let i = 0; i < hull.length; i++) {
    const [x0, y0] = hull[i];
    const [x1, y1] = hull[(i + 1) % hull.length];
    area += x0 * y1 - x1 * y0;
  }
  expect(area).toBeGreaterThan(0);
});

test('depth is the distance to the outline: positive inside, negative outside', () => {
  const hull = convexHull(square);
  expect(hullDepth(hull, 0, 0)).toBeCloseTo(1);
  expect(hullDepth(hull, 0.5, 0)).toBeCloseTo(0.5);
  expect(hullDepth(hull, 1, 0.3)).toBeCloseTo(0);
  expect(hullDepth(hull, 1.5, 0)).toBeCloseTo(-0.5);
  // Past a corner the nearest point is the corner itself.
  expect(hullDepth(hull, 2, 2)).toBeCloseTo(-Math.SQRT2);
});

test('a slice stack follows the shape up its height and is empty above and below it', () => {
  // A cone: radius 1 at h = 0 narrowing to 0.2 at h = 1.
  const pts: [number, number, number][] = [];
  for (let h = 0; h <= 1.0001; h += 0.05) {
    const r = 1 - 0.8 * h;
    for (let k = 0; k < 16; k++) pts.push([h, r * Math.cos((k * Math.PI) / 8), r * Math.sin((k * Math.PI) / 8)]);
  }
  const stack = buildSlices(pts, 0.1);
  expect(stackDepth(stack, 0.05, 0, 0)).toBeGreaterThan(0.85);
  // A slice also takes in its neighbours, so the top slice (0.9..1) reaches down to h = 0.8, radius 0.36.
  expect(stackDepth(stack, 0.95, 0, 0)).toBeLessThan(0.4);
  expect(stackDepth(stack, 0.95, 0.6, 0)).toBeLessThan(0);
  expect(stackDepth(stack, 0.05, 0.6, 0)).toBeGreaterThan(0.2);
  expect(stackDepth(stack, 1.4, 0, 0)).toBe(-Infinity);
  expect(stackDepth(stack, -0.4, 0, 0)).toBe(-Infinity);
});

test('the fast inside test agrees with the depth inside and says "outside" (≤ 0) outside', () => {
  const pts: [number, number, number][] = [];
  for (let h = 0; h <= 1.0001; h += 0.05) for (let k = 0; k < 12; k++) pts.push([h, Math.cos((k * Math.PI) / 6), 0.5 * Math.sin((k * Math.PI) / 6)]);
  const stack = buildSlices(pts, 0.1);
  for (const [h, a, b] of [[0.5, 0, 0], [0.3, 0.6, 0.1], [0.7, -0.2, -0.3]] as const) {
    expect(stackInside(stack, h, a, b)).toBeCloseTo(stackDepth(stack, h, a, b), 9);
  }
  for (const [h, a, b] of [[0.5, 1.5, 0], [0.5, 0, 0.9], [1.6, 0, 0], [-1, 0, 0]] as const) {
    expect(stackInside(stack, h, a, b)).toBeLessThanOrEqual(0);
  }
});

/** A two-bone skinned mesh: `body` at the origin, `arm` a child 0.5 along +X; one vertex per [position, armWeight]. */
function armMesh(verts: [[number, number, number], number][]) {
  const body = new Bone();
  const arm = new Bone();
  arm.name = 'arm';
  arm.position.set(0.5, 0, 0);
  body.add(arm);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(verts.flatMap(([p]) => p), 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(verts.flatMap(() => [1, 0, 0, 0]), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(verts.flatMap(([, w]) => [w, 1 - w, 0, 0]), 4));
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  mesh.add(body);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton([body, arm]));
  return { mesh, arm };
}

test('limb samples sit where the skin puts them, not where their dominant bone alone would carry them', () => {
  // 60% arm, 40% body: turning the arm 90° moves the vertex only part of the way round.
  const { mesh, arm } = armMesh([[[0.6, 0, 0], 0.6]]);
  const limb = sampleLimb([mesh], (b) => b.name === 'arm', arm, 0.01);
  arm.rotation.z = Math.PI / 2;
  mesh.updateMatrixWorld(true);
  // A stand-in body whose "depth" at a point is its height: the deepest sample is the vertex's height.
  const heightIsDepth = { inside: (p: Vector3) => p.y } as unknown as BodyVolume;
  // Rigid with the arm: (0.5, 0.1, 0). Skinned: 0.6·(0.5, 0.1, 0) + 0.4·(0.6, 0, 0) = (0.54, 0.06, 0).
  expect(limb.deepest(heightIsDepth)).toBeCloseTo(0.06, 6);
});

test('limb samples near the joint are left out, measured from where the skin puts them now', () => {
  // Half arm, half body, 0.15 out from the joint: kept at first. Turning the arm right round folds it back onto
  // the joint (skinned: halfway between (0.35, 0, 0) and (0.65, 0, 0)), so now it is in the shoulder zone.
  const { mesh, arm } = armMesh([[[0.65, 0, 0], 0.5]]);
  const limb = sampleLimb([mesh], (b) => b.name === 'arm', arm, 0.1);
  expect(limb.size).toBe(1);
  const everywhereDeep = { inside: () => 1 } as unknown as BodyVolume;
  expect(limb.deepest(everywhereDeep)).toBe(1);
  arm.rotation.z = Math.PI;
  mesh.updateMatrixWorld(true);
  expect(limb.deepest(everywhereDeep)).toBe(0);
});
