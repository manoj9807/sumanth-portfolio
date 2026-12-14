import { AnimationMixer, Bone, Line3, Matrix4, Quaternion, SkinnedMesh, Vector3 } from 'three';
import type { Samurai } from '../scene/samurai';
import { BONE_NAMES, HEAD_AXES, type BoneKey } from './bones';
import { solveTwoBoneIK } from './ik';
import { rotateInCharacterSpace } from './poseMath';
import type { Pose } from './poses';
import { createProps, type Props } from './props';

export interface PoseReport {
  /** Distance from the right hand to where the pose wants it (its grip, when gripping). */
  rightHandError: number;
  /** Distance from the sword's guard to the pose's guard position. */
  swordError: number;
  /** Smallest distance from the blade to any vertex of the (skinned) figure; ~0 means it cuts through. */
  bladeClearance: number;
  /** Direction the cutting edge faces, character space. */
  edge: [number, number, number];
  /** Largest turn of either hand away from its rest angle relative to the forearm, degrees. */
  wristBend: number;
  /** Signed horizontal angle from where his face points to where his body faces, degrees. */
  faceYaw: number;
}

export interface PoseRig {
  apply(pose: Pose): void;
  /** Acceptance measures for the pose last applied. */
  report(): PoseReport;
  props: Props;
}

/** The blade is measured from this far past the guard, so the fingers wrapped behind the guard don't count. */
export const GUARD_SKIP = 0.03;

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const SECONDARY = /^(Hair_|Cloth_|Ropes_)/;
const DEG = Math.PI / 180;
/** Where each elbow should point, as an offset from its shoulder in character space (out, down, back). */
export const RIGHT_ELBOW_POLE = new Vector3(-0.6, -0.5, -0.45);
export const LEFT_ELBOW_POLE = new Vector3(0.6, -0.5, -0.45);

function depth(b: Bone): number {
  let d = 0;
  for (let p = b.parent; p; p = p.parent) d++;
  return d;
}

const scab = new Matrix4();
const mSword = new Matrix4();
const mHand = new Matrix4();
const pHand = new Vector3();
const qHand = new Quaternion();
const gS = new Matrix4();
const gH = new Matrix4();
const pFk = new Vector3();
const pS = new Vector3();
const pH = new Vector3();
const qFk = new Quaternion();
const qS = new Quaternion();
const qH = new Quaternion();
const sTmp = new Vector3();
const pole = new Vector3();
const qParent = new Quaternion();
const UP = new Vector3(0, 1, 0);
const vFace = new Vector3();
const vAhead = new Vector3();
const qBoneW = new Quaternion();
const qParentW = new Quaternion();
const qTurn = new Quaternion();
/** Share of the head turn taken by each neck bone; the head takes whatever is left. */
const NECK_SHARE = 0.3;
const qRoot = new Quaternion();
const vA = new Vector3();
const vB = new Vector3();
const vC = new Vector3();

export function createPoseRig(s: Samurai, basePoseTime: number): PoseRig {
  // Freeze one frame of the idle clip as the base every pose is layered on.
  const sampler = new AnimationMixer(s.root);
  sampler.clipAction(s.idle).play();
  sampler.setTime(basePoseTime);
  sampler.stopAllAction();
  sampler.uncacheRoot(s.root);

  const base: { bone: Bone; p: Vector3; q: Quaternion; sc: Vector3 }[] = [];
  s.root.traverse((o) => {
    if ((o as Bone).isBone && !SECONDARY.test(o.name)) {
      base.push({ bone: o as Bone, p: o.position.clone(), q: o.quaternion.clone(), sc: o.scale.clone() });
    }
  });
  const handBase = (h: Bone) => base.find((b) => b.bone === h)!.q.clone();
  const lHandBase = handBase(s.bones.lHand);
  const rHandBase = handBase(s.bones.rHand);
  const order = (Object.keys(BONE_NAMES) as BoneKey[]).sort((a, b) => depth(s.bones[a]) - depth(s.bones[b]));
  const props = createProps(s);
  const { rUpperArm, rForearm, rHand, lUpperArm, lForearm, lHand } = s.bones;
  const sword = s.props.sword;
  let lastPose: Pose | null = null;
  let rightTarget: Vector3 | null = null;

  /** Left arm by IK so the sword (rigid in the left palm) lands where the pose says. */
  function placeSword(pose: Pose) {
    props.swordMatrixFor(pose.sword, mSword);
    mHand.copy(sword.matrix).invert().premultiply(mSword);
    mHand.decompose(pHand, qHand, sTmp);
    s.root.getWorldQuaternion(qRoot);
    lUpperArm.getWorldPosition(pole).add(sTmp.copy(LEFT_ELBOW_POLE).applyQuaternion(qRoot));
    solveTwoBoneIK(lUpperArm, lForearm, lHand, pHand, pole);
    lHand.parent!.getWorldQuaternion(qParent);
    lHand.quaternion.copy(qParent.invert().multiply(qHand));
    lHand.updateMatrixWorld(true);
  }

  function gripRightHand(pose: Pose, scabbardWorld: Matrix4) {
    const ws = Math.max(0, pose.gripScabbard);
    const wh = Math.max(0, pose.gripHandle);
    const w = Math.min(1, ws + wh);
    rightTarget = null;
    if (w < 1e-3) return;
    rHand.matrixWorld.decompose(pFk, qFk, sTmp);
    props.gripWorld('scabbard', scabbardWorld, gS).decompose(pS, qS, sTmp);
    props.gripWorld('handle', scabbardWorld, gH).decompose(pH, qH, sTmp);
    const h = wh / (ws + wh);
    pS.lerp(pH, h);
    qS.slerp(qH, h);
    pFk.lerp(pS, w);
    qFk.slerp(qS, w);
    rightTarget = pFk.clone();
    s.root.getWorldQuaternion(qRoot);
    rUpperArm.getWorldPosition(pole).add(sTmp.copy(RIGHT_ELBOW_POLE).applyQuaternion(qRoot));
    solveTwoBoneIK(rUpperArm, rForearm, rHand, pFk, pole);
    rHand.parent!.getWorldQuaternion(qParent);
    rHand.quaternion.copy(qParent.invert().multiply(qFk));
    rHand.updateMatrixWorld(true);
  }

  const bodyMeshes: SkinnedMesh[] = [];
  s.root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && m !== s.swordMesh && m !== s.scabbardMesh) bodyMeshes.push(m);
  });

  /** Minimum distance from the segment to any skinned body vertex, in world units. */
  function bodyGap(blade: Line3): number {
    let best = Infinity;
    const v = new Vector3();
    const c = new Vector3();
    for (const m of bodyMeshes) {
      const n = m.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) {
        m.getVertexPosition(i, v);
        m.localToWorld(v);
        const d = blade.closestPointToPoint(v, true, c).distanceToSquared(v);
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  }

  /** Signed horizontal angle (radians) from the face's direction to the figure's forward. */
  function faceYaw(): number {
    vFace.copy(HEAD_AXES.forward).applyQuaternion(s.bones.head.getWorldQuaternion(qBoneW)).setY(0).normalize();
    vAhead.set(0, 0, 1).applyQuaternion(s.root.getWorldQuaternion(qBoneW)).setY(0).normalize();
    return Math.atan2(vFace.z * vAhead.x - vFace.x * vAhead.z, vFace.dot(vAhead));
  }

  /** Turns a bone about the world vertical, keeping its parent. */
  function turnAboutUp(bone: Bone, angle: number) {
    bone.parent!.getWorldQuaternion(qParentW);
    qTurn.setFromAxisAngle(UP, angle).multiply(bone.getWorldQuaternion(qBoneW));
    bone.quaternion.copy(qParentW.invert().multiply(qTurn));
    bone.updateMatrixWorld(true);
  }

  /** Eyes on the opponent: the neck and head turn (pitch kept) so the face points where his body faces. */
  function lookAhead() {
    const a = faceYaw();
    turnAboutUp(s.bones.neck1, a * NECK_SHARE);
    turnAboutUp(s.bones.neck2, a * NECK_SHARE);
    turnAboutUp(s.bones.head, faceYaw());
  }

  return {
    props,
    report() {
      if (!lastPose) throw new Error('report() before any pose was applied');
      s.root.updateMatrixWorld(true);
      const rightHandError = rightTarget ? rHand.getWorldPosition(vA).distanceTo(rightTarget) : 0;
      props.swordSegment(vA, vB);
      const g = lastPose.sword.guard;
      const swordError = vA.distanceTo(s.root.localToWorld(vC.set(g[0], g[1], g[2])));
      const start = vC.subVectors(vB, vA).setLength(GUARD_SKIP).add(vA);
      const bladeClearance = bodyGap(new Line3(start.clone(), vB.clone()));
      s.root.getWorldQuaternion(qRoot).invert();
      const edge = props.edgeDirection(new Vector3()).applyQuaternion(qRoot).toArray() as [number, number, number];
      const wristBend = (Math.max(lHand.quaternion.angleTo(lHandBase), rHand.quaternion.angleTo(rHandBase)) * 180) / Math.PI;
      return { rightHandError, swordError, bladeClearance, edge, wristBend, faceYaw: faceYaw() / DEG };
    },
    apply(pose) {
      lastPose = pose;
      for (const b of base) {
        b.bone.position.copy(b.p);
        b.bone.quaternion.copy(b.q);
        b.bone.scale.copy(b.sc);
      }
      s.root.rotation.y = pose.yaw * DEG;
      s.root.updateMatrixWorld(true);
      for (const key of order) {
        const r = pose.bones[key];
        if (!r) continue;
        for (let i = 0; i < 3; i++) if (r[i] !== 0) rotateInCharacterSpace(s.bones[key], s.root, AXES[i], r[i] * DEG);
      }
      s.root.updateMatrixWorld(true);
      lookAhead();
      placeSword(pose);
      props.scabbardWorld(pose.draw, pose.scabbardToHip, scab);
      gripRightHand(pose, scab);
      props.placeScabbard(scab);
    },
  };
}
