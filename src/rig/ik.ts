import { Object3D, Quaternion, Vector3 } from 'three';

const s = new Vector3();
const e = new Vector3();
const w = new Vector3();
const u = new Vector3();
const v = new Vector3();
const n = new Vector3();
const k = new Vector3();
const a = new Vector3();
const b = new Vector3();
const q = new Quaternion();
const qp = new Quaternion();
const qpi = new Quaternion();

/** Applies a world-space rotation delta to a bone about its own pivot. */
export function rotateBoneWorld(bone: Object3D, delta: Quaternion): void {
  if (bone.parent) bone.parent.getWorldQuaternion(qp);
  else qp.identity();
  qpi.copy(qp).invert();
  bone.quaternion.premultiply(qp).premultiply(delta).premultiply(qpi);
  bone.updateMatrixWorld(true);
}

function signedAngle(from: Vector3, to: Vector3, axis: Vector3): number {
  const ang = from.angleTo(to);
  return n.crossVectors(from, to).dot(axis) < 0 ? -ang : ang;
}

/**
 * Analytic two-bone IK in world space: bends `lower` and swings `upper` so `end` reaches `target`
 * (or points straight at it when out of reach), with the elbow turned toward `pole`.
 */
export function solveTwoBoneIK(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3): void {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(s);
  lower.getWorldPosition(e);
  end.getWorldPosition(w);
  const lenA = s.distanceTo(e);
  const lenB = e.distanceTo(w);
  const reach = Math.min(Math.max(s.distanceTo(target), Math.abs(lenA - lenB) + 1e-5), lenA + lenB - 1e-5);

  // 1. Elbow angle from the law of cosines.
  u.subVectors(s, e);
  v.subVectors(w, e);
  const current = u.angleTo(v);
  const wanted = Math.acos(Math.min(1, Math.max(-1, (lenA * lenA + lenB * lenB - reach * reach) / (2 * lenA * lenB))));
  n.crossVectors(u, v);
  if (n.lengthSq() < 1e-12) {
    // Straight arm: bend in the plane that contains the pole.
    n.crossVectors(u, a.subVectors(pole, e));
    if (n.lengthSq() < 1e-12) n.set(0, 0, 1);
  }
  n.normalize();
  rotateBoneWorld(lower, q.setFromAxisAngle(n, wanted - current));

  // 2. Swing the whole arm so the end points at the target.
  end.getWorldPosition(w);
  a.subVectors(w, s).normalize();
  b.subVectors(target, s).normalize();
  rotateBoneWorld(upper, q.setFromUnitVectors(a, b));

  // 3. Twist about the shoulder→target axis so the elbow faces the pole.
  k.copy(b);
  lower.getWorldPosition(e);
  a.subVectors(e, s);
  a.sub(v.copy(k).multiplyScalar(a.dot(k)));
  b.subVectors(pole, s);
  b.sub(v.copy(k).multiplyScalar(b.dot(k)));
  if (a.lengthSq() > 1e-10 && b.lengthSq() > 1e-10) {
    rotateBoneWorld(upper, q.setFromAxisAngle(k, signedAngle(a, b, k)));
  }
}
