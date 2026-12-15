import { Vector3, type Bone, type SkinnedMesh } from 'three';

/** The sword's measured points, in world space as its bone carries them. */
export interface Blade {
  /** Tsuba (guard) and tip: the cutting length. */
  swordSegment(outBase: Vector3, outTip: Vector3): void;
  tsubaWorld(out: Vector3): Vector3;
  pommelWorld(out: Vector3): Vector3;
}

/** Converts bind-space mesh points to the bone's own space: boneInverse · bindMatrix · v. */
function toBoneSpace(mesh: SkinnedMesh, bone: Bone, p: Vector3): Vector3 {
  const i = mesh.skeleton.bones.indexOf(bone);
  if (i < 0) throw new Error(`bone ${bone.name} is not in mesh ${mesh.name}'s skeleton`);
  return p.clone().applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[i]);
}

/**
 * Measures a sword mesh rigidly bound to its bone. The length axis is the bounding box's longest side; the tsuba
 * is the widest cross-section away from both ends, and since the blade is longer than the handle, the end far
 * from it is the tip.
 */
export function createBlade(mesh: SkinnedMesh, bone: Bone): Blade {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const size = box.getSize(new Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  const [u, w] = [0, 1, 2].filter((k) => k !== axis);
  const c = box.getCenter(new Vector3());
  const min = box.min.getComponent(axis);
  const len = size.getComponent(axis);
  const pos = g.getAttribute('position');
  const samples: [number, number][] = [];
  let widest = 0;
  let at = -1;
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const t = (p.getComponent(axis) - min) / len;
    const r = Math.hypot(p.getComponent(u) - c.getComponent(u), p.getComponent(w) - c.getComponent(w));
    samples.push([t, r]);
    if (t > 0.15 && t < 0.85 && r > widest) [widest, at] = [r, t];
  }
  if (at < 0) throw new Error(`no cross-section found along ${mesh.name}`);
  let sum = 0;
  let n = 0;
  for (const [t, r] of samples) if (Math.abs(t - at) < 0.03 && r > 0.85 * widest) (sum += t), n++;
  const tsubaT = sum / n;

  const end = (v: number) => c.clone().setComponent(axis, v);
  const lo = end(min);
  const hi = end(min + len);
  const tsubaBind = lo.clone().lerp(hi, tsubaT);
  const [tipBind, pommelBind] = tsubaT > 0.5 ? [lo, hi] : [hi, lo];
  const tip = toBoneSpace(mesh, bone, tipBind);
  const tsuba = toBoneSpace(mesh, bone, tsubaBind);
  const pommel = toBoneSpace(mesh, bone, pommelBind);
  return {
    swordSegment(outBase, outTip) {
      outBase.copy(tsuba).applyMatrix4(bone.matrixWorld);
      outTip.copy(tip).applyMatrix4(bone.matrixWorld);
    },
    tsubaWorld: (out) => out.copy(tsuba).applyMatrix4(bone.matrixWorld),
    pommelWorld: (out) => out.copy(pommel).applyMatrix4(bone.matrixWorld),
  };
}
