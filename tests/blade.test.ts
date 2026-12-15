import { Bone, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { expect, test } from '@playwright/test';
import { createBlade } from '../src/rig/blade';

/**
 * A stick sword along x, rigidly bound to one bone: a thin blade from the tip to the tsuba, a wide guard ring at
 * the tsuba, and a thin handle on to the pommel. `dir` puts the tip at -x (1) or +x (-1).
 */
function sword(dir: 1 | -1): { mesh: SkinnedMesh; bone: Bone } {
  const pts: number[] = [];
  const ring = (x: number, r: number) => {
    for (let k = 0; k < 8; k++) pts.push(dir * x, r * Math.cos((k * Math.PI) / 4), r * Math.sin((k * Math.PI) / 4));
  };
  for (let x = -1; x <= 0.5 + 1e-9; x += 0.05) ring(x, 0.01); // tip at -1, pommel at 0.5
  ring(0, 0.04); // the tsuba
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const n = pts.length / 3;
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const bone = new Bone();
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  mesh.add(bone);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton([bone]));
  return { mesh, bone };
}

for (const dir of [1, -1] as const) {
  test(`finds tip, tsuba and pommel from the geometry (tip at ${dir > 0 ? '-x' : '+x'})`, () => {
    const { mesh, bone } = sword(dir);
    const blade = createBlade(mesh, bone);
    const base = new Vector3();
    const tip = new Vector3();
    blade.swordSegment(base, tip);
    expect(base.distanceTo(new Vector3(0, 0, 0))).toBeLessThan(0.02);
    expect(tip.distanceTo(new Vector3(-dir, 0, 0))).toBeLessThan(1e-6);
    expect(blade.tsubaWorld(new Vector3()).distanceTo(base)).toBeLessThan(1e-9);
    expect(blade.pommelWorld(new Vector3()).distanceTo(new Vector3(dir * 0.5, 0, 0))).toBeLessThan(1e-6);
  });
}

test('follows the bone as it moves', () => {
  const { mesh, bone } = sword(1);
  const blade = createBlade(mesh, bone);
  bone.rotation.z = Math.PI / 2; // tip from -x round to -y
  bone.position.set(0, 1, 0);
  mesh.updateMatrixWorld(true);
  const base = new Vector3();
  const tip = new Vector3();
  blade.swordSegment(base, tip);
  expect(tip.distanceTo(new Vector3(0, 0, 0))).toBeLessThan(1e-6);
  expect(blade.pommelWorld(new Vector3()).distanceTo(new Vector3(0, 1.5, 0))).toBeLessThan(1e-6);
});
