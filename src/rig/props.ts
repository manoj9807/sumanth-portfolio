import { Box3, Matrix4, Quaternion, SkinnedMesh, Vector3, type Bone } from 'three';
import type { Samurai } from '../scene/samurai';
import { swordDirection, type SwordSpec } from './poses';

export type GripKind = 'scabbard' | 'handle';

export interface Props {
  /** Computes and places the scabbard in one go. */
  apply(draw: number, scabbardToHip: number): void;
  /** World transform the scabbard should have; independent of where the right hand currently is. */
  scabbardWorld(draw: number, scabbardToHip: number, out: Matrix4): Matrix4;
  /** Sets the scabbard bone so it lands on `world`, whatever its parent (the right palm) is doing. */
  placeScabbard(world: Matrix4): void;
  /** World transform of the right-hand bone when gripping the scabbard mouth or the sword handle. */
  gripWorld(kind: GripKind, scabbardWorld: Matrix4, out: Matrix4): Matrix4;
  /** World matrix for the sword bone that realises `spec` (guard position, blade direction, roll; character space). */
  swordMatrixFor(spec: SwordSpec, out: Matrix4): Matrix4;
  /** World direction the cutting edge currently faces. */
  edgeDirection(out: Vector3): Vector3;
  /** The SwordSpec that reproduces the model's own base hold (measured at creation). */
  baseSword: SwordSpec;
  /** World positions of the blade's guard end (base) and tip, for the slash trail. */
  swordSegment(outBase: Vector3, outTip: Vector3): void;
}

/** How far the right hand slides from the scabbard mouth up onto the handle, metres. */
export const HANDLE_SHIFT = 0.09;
/** Clearance past the blade tip when fully drawn, metres. */
const DRAW_CLEARANCE = 0.05;
/** Guard position along the sword, as a fraction from tip (0) to pommel (1); measured on the source mesh. */
const GUARD_FRACTION = 0.583;

/** Converts bind-space mesh points to the bone's own space: boneInverse · bindMatrix · v. */
function toBoneSpace(mesh: SkinnedMesh, bone: Bone, p: Vector3): Vector3 {
  const i = mesh.skeleton.bones.indexOf(bone);
  if (i < 0) throw new Error(`bone ${bone.name} is not in mesh ${mesh.name}'s skeleton`);
  return p.clone().applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[i]);
}

/** End points of a rigid prop along its length axis (bind-space Y), returned in its bone's space. */
function propEnds(mesh: SkinnedMesh, bone: Bone): { low: Vector3; high: Vector3 } {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox as Box3;
  const c = box.getCenter(new Vector3());
  return {
    low: toBoneSpace(mesh, bone, new Vector3(c.x, box.min.y, c.z)),
    high: toBoneSpace(mesh, bone, new Vector3(c.x, box.max.y, c.z)),
  };
}

/** Mean of `f` over the blade vertices whose position along guard→tip lies in [t0, t1]. */
function bandMean(samples: { t: number; off: Vector3 }[], t0: number, t1: number, f: (v: Vector3) => number): number {
  let sum = 0;
  let n = 0;
  for (const s of samples) if (s.t >= t0 && s.t <= t1) (sum += f(s.off)), n++;
  if (n === 0) throw new Error(`no blade vertices between t=${t0} and t=${t1}`);
  return sum / n;
}

/**
 * Unit direction, in the sword bone's space, from the blade's spine to its cutting edge.
 * The blade's width axis is the main spread of its cross-section mid-blade; a katana's edge is on the
 * convex side of its curve, so the middle of the blade bows away from the guard→tip line toward the edge.
 * Comparing the middle band with the two end bands cancels any constant cross-section bias and any tilt of the line.
 */
function edgeInBoneSpace(mesh: SkinnedMesh, bone: Bone, guard: Vector3, tip: Vector3): Vector3 {
  const i = mesh.skeleton.bones.indexOf(bone);
  const toBone = new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[i], mesh.bindMatrix);
  const axis = tip.clone().sub(guard);
  const len = axis.length();
  axis.divideScalar(len);
  const pos = mesh.geometry.attributes.position;
  const samples: { t: number; off: Vector3 }[] = [];
  const v = new Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).applyMatrix4(toBone).sub(guard);
    const along = v.dot(axis);
    const t = along / len;
    if (t > 0.08 && t < 0.92) samples.push({ t, off: v.clone().addScaledVector(axis, -along) });
  }
  // Width axis: principal direction of the mid-blade offsets (power iteration on their covariance).
  const mid = samples.filter((s) => s.t >= 0.4 && s.t <= 0.6);
  const mean = mid.reduce((m, s) => m.add(s.off), new Vector3()).divideScalar(mid.length);
  let w = new Vector3(1, 0.3, 0.7).projectOnPlane(axis).normalize();
  for (let it = 0; it < 32; it++) {
    const next = new Vector3();
    for (const s of mid) {
      const d = s.off.clone().sub(mean);
      next.addScaledVector(d, d.dot(w));
    }
    w = next.projectOnPlane(axis).normalize();
  }
  const along = (o: Vector3) => o.dot(w);
  const bow = bandMean(samples, 0.4, 0.6, along) - (bandMean(samples, 0.1, 0.25, along) + bandMean(samples, 0.75, 0.9, along)) / 2;
  return bow >= 0 ? w : w.negate();
}

/** The edge's reference "roll 0" direction for blade direction d (character space): down, leaning forward as the blade turns vertical. */
function edgeReference(d: Vector3, out: Vector3): Vector3 {
  out.set(0, -1, Math.abs(d.y));
  return out.addScaledVector(d, -out.dot(d)).normalize();
}

const mA = new Matrix4();
const mB = new Matrix4();
const mT = new Matrix4();
const pA = new Vector3();
const pB = new Vector3();
const sA = new Vector3();
const sB = new Vector3();
const qA = new Quaternion();
const qB = new Quaternion();

/** Must be created while the samurai is in its base (sheathed, two-hand) pose with matrices up to date. */
export function createProps(s: Samurai): Props {
  const { sword, scabbard } = s.props;
  const pelvis = s.bones.pelvis;
  s.root.updateMatrixWorld(true);

  // Sword: tip at the low end of the source mesh, pommel at the high end.
  const swordEnds = propEnds(s.swordMesh, sword);
  const tipLocal = swordEnds.low;
  const guardLocal = tipLocal.clone().lerp(swordEnds.high, GUARD_FRACTION);
  const bladeLocal = guardLocal.distanceTo(tipLocal);
  const bladeWorld = guardLocal.clone().applyMatrix4(sword.matrixWorld).distanceTo(tipLocal.clone().applyMatrix4(sword.matrixWorld));
  const towardTip = tipLocal.clone().sub(guardLocal).normalize();
  const drawDistanceLocal = bladeLocal + (DRAW_CLEARANCE * bladeLocal) / bladeWorld;

  // Scabbard relative to the sword while sheathed.
  const S0 = sword.matrixWorld.clone().invert().multiply(scabbard.matrixWorld);

  // Hip anchor: where the model itself carries the scabbard at rest (right hip — this samurai draws left-handed),
  // held relative to the pelvis so it rides along with the hips.
  const H = pelvis.matrixWorld.clone().invert().multiply(scabbard.matrixWorld);

  // Right-hand grips, captured from the model's own sheathed hold.
  const rHand = s.bones.rHand;
  const gripScabbard = scabbard.matrixWorld.clone().invert().multiply(rHand.matrixWorld);
  const shiftLocal = (HANDLE_SHIFT * bladeLocal) / bladeWorld;
  const gripHandle = new Matrix4()
    .makeTranslation(-towardTip.x * shiftLocal, -towardTip.y * shiftLocal, -towardTip.z * shiftLocal)
    .multiply(sword.matrixWorld.clone().invert())
    .multiply(rHand.matrixWorld);

  // Sword frame in bone space: blade direction, edge, and their cross product.
  const edgeLocal = edgeInBoneSpace(s.swordMesh, sword, guardLocal, tipLocal);
  const localFrame = new Matrix4().makeBasis(towardTip, edgeLocal, new Vector3().crossVectors(towardTip, edgeLocal)).transpose();
  const swordScale = sword.getWorldScale(new Vector3());
  const qRoot = new Quaternion();
  const qTmp = new Quaternion();
  const mRot = new Matrix4();
  const vDir = new Vector3();
  const vEdge = new Vector3();
  const vRef = new Vector3();
  const vGuard = new Vector3();

  // The spec that reproduces the base hold: measured from the sword's own world transform now.
  const baseSword: SwordSpec = (() => {
    const rootInv = s.root.getWorldQuaternion(new Quaternion()).invert();
    const g = s.root.worldToLocal(guardLocal.clone().applyMatrix4(sword.matrixWorld));
    const d = towardTip.clone().transformDirection(sword.matrixWorld).applyQuaternion(rootInv);
    const e = edgeLocal.clone().transformDirection(sword.matrixWorld).applyQuaternion(rootInv);
    const ref = edgeReference(d, new Vector3());
    const roll = Math.atan2(new Vector3().crossVectors(ref, e).dot(d), ref.dot(e));
    const deg = 180 / Math.PI;
    return { guard: [g.x, g.y, g.z], heading: Math.atan2(d.x, d.z) * deg, pitch: Math.asin(d.y) * deg, roll: roll * deg };
  })();

  const props: Props = {
    baseSword,
    swordMatrixFor(spec, out) {
      vDir.fromArray(swordDirection(spec));
      edgeReference(vDir, vEdge).applyAxisAngle(vDir, (spec.roll * Math.PI) / 180);
      mRot.makeBasis(vDir, vEdge, vRef.crossVectors(vDir, vEdge)).multiply(localFrame);
      qTmp.setFromRotationMatrix(mRot).premultiply(s.root.getWorldQuaternion(qRoot));
      out.compose(vGuard.set(0, 0, 0), qTmp, swordScale);
      s.root.localToWorld(vGuard.set(spec.guard[0], spec.guard[1], spec.guard[2]));
      return out.setPosition(vGuard.sub(pA.copy(guardLocal).applyMatrix4(out)));
    },
    scabbardWorld(draw, scabbardToHip, out) {
      s.root.updateMatrixWorld(true);
      const d = draw * drawDistanceLocal;
      mT.makeTranslation(towardTip.x * d, towardTip.y * d, towardTip.z * d);
      out.copy(sword.matrixWorld).multiply(mT).multiply(S0);
      mB.copy(pelvis.matrixWorld).multiply(H);
      out.decompose(pA, qA, sA);
      mB.decompose(pB, qB, sB);
      const k = Math.min(1, Math.max(0, scabbardToHip));
      pA.lerp(pB, k);
      qA.slerp(qB, k);
      sA.lerp(sB, k);
      return out.compose(pA, qA, sA);
    },
    placeScabbard(world) {
      mA.copy(world);
      const parent = scabbard.parent;
      if (parent) {
        parent.updateMatrixWorld(true);
        mA.premultiply(mB.copy(parent.matrixWorld).invert());
      }
      mA.decompose(scabbard.position, scabbard.quaternion, scabbard.scale);
      scabbard.updateMatrixWorld(true);
    },
    gripWorld(kind, scabbardWorld, out) {
      return kind === 'scabbard'
        ? out.copy(scabbardWorld).multiply(gripScabbard)
        : out.copy(sword.matrixWorld).multiply(gripHandle);
    },
    apply(draw, scabbardToHip) {
      props.placeScabbard(props.scabbardWorld(draw, scabbardToHip, new Matrix4()));
    },
    edgeDirection(out) {
      return out.copy(edgeLocal).transformDirection(sword.matrixWorld);
    },
    swordSegment(outBase, outTip) {
      outBase.copy(guardLocal).applyMatrix4(sword.matrixWorld);
      outTip.copy(tipLocal).applyMatrix4(sword.matrixWorld);
    },
  };
  return props;
}
