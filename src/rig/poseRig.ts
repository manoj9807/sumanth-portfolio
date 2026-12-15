import { AnimationMixer, Bone, Line3, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import type { Samurai } from '../scene/samurai';
import { BONE_NAMES, HEAD_AXES, type BoneKey } from './bones';
import { createBodyVolume, dominantBone, sampleLimb } from './bodyVolume';
import { createFingers } from './fingers';
import { ELBOW_IN, ELBOW_OUT, elbowSwing, wristAnatomy, wristCost, type ArmState, type WristAnatomy } from './anatomy';
import { solveTwoBoneIK } from './ik';
import { rotateInCharacterSpace } from './poseMath';
import type { Pose } from './poses';
import { createProps, type Props, type PropsOptions } from './props';

export interface PoseReport {
  /** Distance from the right hand to where the pose wants it (its grip, when gripping). */
  rightHandError: number;
  /** Distance from the sword's guard to the pose's guard position. */
  swordError: number;
  /** Smallest distance from the blade to any vertex of the (skinned) figure; ~0 means it cuts through. */
  bladeClearance: number;
  /** Direction the cutting edge faces, character space. */
  edge: [number, number, number];
  /** Direction from the guard to the tip, character space. */
  blade: [number, number, number];
  /** How far behind the tsuba, along the handle, each fist (mean of its finger roots) sits, metres: [left, right]. */
  handsBehindGuard: [number, number];
  /** Length of the handle, tsuba to pommel, metres. */
  handleLength: number;
  /** Length of the wrapped grip, tsuba to the pommel cap, metres. */
  gripLength: number;
  /**
   * What hides his face: arm vertices, and blade points every 2 cm, inside FACE_WINDOW (character space, the box
   * ahead of his eyes, nose and mouth). Zero: his face is in view.
   */
  faceCover: number;
  /**
   * [left, right]: each elbow's swing from its natural hang (ELBOW_POLE) about the shoulder→hand line, degrees:
   * positive out to the side, negative in across the chest.
   */
  elbowSwing: [number, number];
  /** Each wrist and forearm read anatomically (degrees): pronation, flexion, ulnar deviation. */
  anatomy: { left: WristAnatomy; right: WristAnatomy };
  /** Largest turn of either hand away from its rest angle relative to the forearm, degrees. */
  wristBend: number;
  /** Signed horizontal angle from where his face points to where his body faces, degrees. */
  faceYaw: number;
  /** With both hands on the handle: how far (degrees) the right hand is from the mirror image of the left; else null. */
  gripMirror: number | null;
  /** Largest bend of either wrist from straight (bind pose), twist about the forearm excluded, degrees. */
  wristSwing: number;
  /** Largest twist of either hand about its forearm, against straight (bind pose), degrees. */
  wristTwist: number;
  /** [swing, twist] per hand, degrees. */
  wrists: { left: [number, number]; right: [number, number] };
  /**
   * How deep (metres) the deepest vertex of each arm (sleeve, forearm, hand; the right arm's armour too) sits
   * inside the body (torso, neck, head), skinned exactly, outside SHOULDER_ZONE of its shoulder: [left, right].
   * Zero or less means clear.
   */
  armInBody: [number, number];
  /** How deep (metres) the deepest point of the handle, tsuba to pommel, sits inside the body; ≤ 0 is clear. */
  handleInBody: number;
  /** How each hand on the handle holds it (null for a hand that isn't on it): see HandGrip. */
  grip: { left: HandGrip | null; right: HandGrip | null };
}

/**
 * A hand on the handle, measured on its skinned vertices against the handle's surface (metres; negative = inside
 * the handle). Digits in order thumb, index, middle, ring, little.
 */
export interface HandGrip {
  /** Per digit: the nearest any of its vertices comes to the handle surface (negative: it sinks into the handle). */
  digits: number[];
  /** Per digit: the same for its last joint only — near zero when the finger curls round onto the handle. */
  tips: number[];
  /** The palm's nearest approach: near zero when the handle lies in the palm. */
  palm: number;
  /**
   * Where the hand ends along the handle: its nearest vertex's distance behind the tsuba's back face, and its
   * farthest vertex's distance short of the pommel cap, metres (negative: on the tsuba or the cap).
   */
  ends: [number, number];
}

export interface PoseRig {
  apply(pose: Pose): void;
  /** Acceptance measures for the pose last applied (`clearance: false` skips the slow blade-to-body scan). */
  report(opts?: { clearance?: boolean }): PoseReport;
  /** Authoring aid: world positions of arm vertices more than `minDepth` inside the body, as armInBody counts them. */
  overlapPoints(minDepth: number): Vector3[];
  /** Authoring aid: each hand's finger bends from straight the last wrap chose, degrees (thumb first, knuckle out). */
  fingerBends(): { left: number[][]; right: number[][] };
  props: Props;
}

/** Mean world position of a hand's four finger roots: the middle of the fist. */
function fist(hand: Object3D): Vector3 {
  const roots = hand.children.filter((c) => /Digit[2-5]1_/.test(c.name));
  if (roots.length !== 4) throw new Error(`expected 4 finger roots on ${hand.name}, found ${roots.length}`);
  return roots.reduce((m, c) => m.add(c.getWorldPosition(new Vector3())), new Vector3()).divideScalar(4);
}

/** The blade is measured from this far past the guard, so the fingers wrapped behind the guard don't count. */
export const GUARD_SKIP = 0.03;

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
/** Around the shoulder joint the sleeve is sewn to the body: arm vertices this close to it don't count as overlap. */
export const SHOULDER_ZONE = 0.12;
/** Bones whose vertices make up the body the arms must stay out of. */
const BODY_BONES: BoneKey[] = ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'];
/** Bones carrying each arm's vertices (the right arm wears the shoulder and forearm armour). */
export const LEFT_ARM_BONE = /^CATRigLArm(1|2|Palm|Digit)/;
export const RIGHT_ARM_BONE = /^(CATRigRArm(1|2|Palm|Digit)|Armor0)/;
const SECONDARY = /^(Hair_|Cloth_|Ropes_)/;
const DEG = Math.PI / 180;
/** Where each elbow should point, as an offset from its shoulder in character space (out, down, back). */
export const RIGHT_ELBOW_POLE = new Vector3(-0.6, -0.5, -0.45);
export const LEFT_ELBOW_POLE = new Vector3(0.6, -0.5, -0.45);

/** A skinned body mesh whose skeleton holds all the given bones (for bind-pose measurements). */
function bodyMeshesWith(s: Samurai, ...bones: Bone[]): SkinnedMesh {
  let found: SkinnedMesh | null = null;
  s.root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!found && m.isSkinnedMesh && bones.every((b) => m.skeleton.bones.includes(b))) found = m;
  });
  if (!found) throw new Error('no skinned mesh carries both hands');
  return found;
}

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
/** Elbow swings tried around the shoulder→hand line before refining the best. */
/** Spacing of the first pass over the elbow's swing (radians); a golden-section search refines the best. */
const ELBOW_STEP = (10 * Math.PI) / 180;
/** Share of the hand's twist the forearm takes (it pronates); the wrist keeps the rest. */
const FOREARM_TWIST = 0.8;
/** An arm may touch the body this deep (metres) for free: sleeves brush the kimono. */
/** Spacing of the solver's arm samples (metres): at 3 cm they read the exact overlap to within a centimetre. */
const LIMB_VOXEL = 0.03;
const OVERLAP_FREE = 0.02;
/** Cost per metre of arm inside the body past OVERLAP_FREE (wrist bend costs 1 per radian): 10 cm ≈ 170° of wrist. */
const OVERLAP_WEIGHT = 30;
const qF = new Quaternion();
const qL = new Quaternion();
const qT = new Quaternion();
const vAxis = new Vector3();
const vPerp = new Vector3();
const vS = new Vector3();
const vE = new Vector3();
const qRootInv = new Quaternion();

interface Arm {
  upper: Bone;
  fore: Bone;
  hand: Bone;
  upperBase: Quaternion;
  foreBase: Quaternion;
  handBase: Quaternion;
  /** Preferred elbow direction from the shoulder, character space (out, down, back). */
  pole: Vector3;
  /** +1 for the left arm (+X is his left), -1 for the right. */
  side: 1 | -1;
}

/** Signed twist (radians) of q about the unit axis a, and its swing (radians). */
function swingTwist(q: Quaternion, a: Vector3): { swing: number; twist: number } {
  const d = q.x * a.x + q.y * a.y + q.z * a.z;
  qT.set(a.x * d, a.y * d, a.z * d, q.w);
  if (qT.lengthSq() < 1e-12) qT.identity();
  else qT.normalize();
  const twist = 2 * Math.atan2(qT.x * a.x + qT.y * a.y + qT.z * a.z, qT.w);
  return { swing: q.angleTo(qT), twist: Math.atan2(Math.sin(twist), Math.cos(twist)) };
}
const qRoot = new Quaternion();
const vA = new Vector3();
const vB = new Vector3();
const vC = new Vector3();
const vD = new Vector3();
const vW = new Vector3();
/**
 * The box ahead of his face, in character space (metres): eyes, nose and mouth, from just in front of the skin
 * out to 1.2 m. An arm or the blade in it hides his face from the camera.
 */
export const FACE_WINDOW = { halfWidth: 0.08, y: [1.54, 1.78], z: [0.06, 1.2] } as const;
const qA = new Quaternion();
const qB = new Quaternion();
const mMirror = new Matrix4();
const mRot = new Matrix4();
/** The rig mirrors its palms with local Z flipped (measured in the bind pose: F = diag(1, 1, -1)). */
export const PALM_MIRROR = new Matrix4().makeScale(1, 1, -1);

export function createPoseRig(s: Samurai, basePoseTime: number, opts: PropsOptions = {}): PoseRig {
  // Freeze one frame of the idle clip as the base every pose is layered on.
  const sampler = new AnimationMixer(s.root);
  sampler.clipAction(s.idle).play();
  sampler.setTime(basePoseTime);
  sampler.stopAllAction();
  sampler.uncacheRoot(s.root);
  // Props first: they measure the model's own hold, then turn the sword to the diagonal grip, which the
  // base below must capture.
  const props = createProps(s, opts);

  const base: { bone: Bone; p: Vector3; q: Quaternion; sc: Vector3 }[] = [];
  s.root.traverse((o) => {
    if ((o as Bone).isBone && !SECONDARY.test(o.name)) {
      base.push({ bone: o as Bone, p: o.position.clone(), q: o.quaternion.clone(), sc: o.scale.clone() });
    }
  });
  const handBase = (h: Bone) => base.find((b) => b.bone === h)!.q.clone();
  const lHandBase = handBase(s.bones.lHand);
  const rHandBase = handBase(s.bones.rHand);
  // A straight wrist: the hand's rotation against its forearm in the bind (A-) pose. (The idle frame's own
  // sheathed hold already bends the left wrist ~40°, so it is no reference for "natural".)
  const bindMesh = bodyMeshesWith(s, s.bones.lHand, s.bones.rHand);
  const bindLocal = (b: Bone) => {
    const bones = bindMesh.skeleton.bones;
    const world = (x: Bone) => bindMesh.skeleton.boneInverses[bones.indexOf(x)].clone().invert();
    const m = world(b.parent as Bone).invert().multiply(world(b));
    const q = new Quaternion();
    m.decompose(new Vector3(), q, new Vector3());
    return q;
  };
  const lHandStraight = bindLocal(s.bones.lHand);
  const rHandStraight = bindLocal(s.bones.rHand);
  const order = (Object.keys(BONE_NAMES) as BoneKey[]).sort((a, b) => depth(s.bones[a]) - depth(s.bones[b]));
  const { rUpperArm, rForearm, rHand, lUpperArm, lForearm, lHand } = s.bones;
  const baseOf = (b: Bone) => base.find((x) => x.bone === b)!.q.clone();
  const leftArm: Arm = {
    upper: lUpperArm, fore: lForearm, hand: lHand,
    upperBase: baseOf(lUpperArm), foreBase: baseOf(lForearm), handBase: lHandStraight,
    pole: LEFT_ELBOW_POLE, side: 1,
  };
  const rightArm: Arm = {
    upper: rUpperArm, fore: rForearm, hand: rHand,
    upperBase: baseOf(rUpperArm), foreBase: baseOf(rForearm), handBase: rHandStraight,
    pole: RIGHT_ELBOW_POLE, side: -1,
  };

  /** Puts the arm back to its base and solves IK with the elbow swung `angle` from the preferred pole. */
  function tryElbow(arm: Arm, target: Vector3, angle: number) {
    arm.upper.quaternion.copy(arm.upperBase);
    arm.fore.quaternion.copy(arm.foreBase);
    arm.upper.updateMatrixWorld(true);
    arm.upper.getWorldPosition(vS);
    s.root.getWorldQuaternion(qRoot);
    vAxis.subVectors(target, vS).normalize();
    vPerp.copy(arm.pole).applyQuaternion(qRoot).projectOnPlane(vAxis).normalize().applyAxisAngle(vAxis, angle);
    pole.copy(vS).addScaledVector(vPerp, 0.5);
    solveTwoBoneIK(arm.upper, arm.fore, arm.hand, target, pole);
  }

  /**
   * Each hand's own axes in its bone space, read off the authored hold while the rig stands in its base frame:
   * wrist → knuckles, the way the palm faces (the curled fingers close toward it), and the thumb side.
   */
  const handAxes = (hand: Bone) => {
    const knuckles = hand.children.filter((c) => /Digit[2-5]1_/.test(c.name));
    const thumbRoot = hand.children.find((c) => /Digit11_/.test(c.name));
    if (knuckles.length !== 4 || !thumbRoot) throw new Error(`expected four finger roots and a thumb on ${hand.name}`);
    const mid = knuckles.reduce((m, c) => m.add(c.position), new Vector3()).divideScalar(4);
    const along = mid.clone().normalize();
    const toHand = hand.matrixWorld.clone().invert();
    const tips = new Vector3();
    for (const k of knuckles) {
      let t: Object3D = k;
      for (let next = t.children.find((c) => /Digit/.test(c.name)); next; next = t.children.find((c) => /Digit/.test(c.name))) t = next;
      tips.add(t.getWorldPosition(new Vector3()).applyMatrix4(toHand));
    }
    const palm = tips.divideScalar(4).sub(mid).projectOnPlane(along);
    if (palm.lengthSq() < 1e-8) throw new Error(`the fingers of ${hand.name} are straight: no palm side to read`);
    palm.normalize();
    const thumb = thumbRoot.position.clone().projectOnPlane(along).projectOnPlane(palm);
    if (thumb.lengthSq() < 1e-8) throw new Error(`no thumb side on ${hand.name}`);
    return { along, palm, thumb: thumb.normalize() };
  };
  s.root.updateMatrixWorld(true);
  const axesOf = new Map([[lHand, handAxes(lHand)], [rHand, handAxes(rHand)]]);
  const qHandW = new Quaternion();
  /** The arm as it stands, in world space, for the anatomy measures. */
  function armState(arm: Arm): ArmState {
    const ax = axesOf.get(arm.hand)!;
    arm.hand.getWorldQuaternion(qHandW);
    return {
      side: arm.side,
      shoulder: arm.upper.getWorldPosition(new Vector3()),
      elbow: arm.fore.getWorldPosition(new Vector3()),
      wrist: arm.hand.getWorldPosition(new Vector3()),
      along: ax.along.clone().applyQuaternion(qHandW),
      palm: ax.palm.clone().applyQuaternion(qHandW),
      thumb: ax.thumb.clone().applyQuaternion(qHandW),
    };
  }
  /** The arm's natural elbow direction in world space. */
  const worldPole = (arm: Arm) => arm.pole.clone().applyQuaternion(s.root.getWorldQuaternion(qRoot));
  const anatomyOf = (arm: Arm): WristAnatomy => wristAnatomy(armState(arm), worldPole(arm));
  const swingOf = (arm: Arm): number => {
    const a = armState(arm);
    return elbowSwing(a.shoulder, a.elbow, a.wrist, worldPole(arm), arm.side);
  };

  /** Rolls the forearm by most of the hand's twist (it pronates), then turns the hand to world rotation `q`. */
  function finishArm(arm: Arm, q: Quaternion) {
    qL.copy(arm.fore.getWorldQuaternion(qF)).invert().multiply(q).multiply(qT.copy(arm.handBase).invert());
    vAxis.copy(arm.hand.position).normalize();
    const { twist } = swingTwist(qL, vAxis);
    arm.fore.quaternion.multiply(qT.setFromAxisAngle(vAxis, twist * FOREARM_TWIST));
    arm.fore.updateMatrixWorld(true);
    arm.hand.parent!.getWorldQuaternion(qParent);
    arm.hand.quaternion.copy(qParent.invert().multiply(q));
    arm.hand.updateMatrixWorld(true);
  }

  /**
   * How unnatural the arm is with the hand at world rotation `q`: the wrist read anatomically (pronation against
   * the elbow's hinge, flexion, deviation), elbows lifted over the shoulder line or far behind the back, and above
   * all any of the arm (sleeve and armour included) inside the body. Leaves the arm finished.
   */
  function armCost(arm: Arm, q: Quaternion): number {
    s.root.getWorldQuaternion(qRootInv).invert();
    arm.upper.getWorldPosition(vS);
    arm.fore.getWorldPosition(vE);
    vE.sub(vS).applyQuaternion(qRootInv); // elbow from shoulder, character space
    const high = Math.max(0, vE.y + 0.04); // elbows hang below the shoulder line
    const behind = Math.max(0, -vE.z - 0.18); // and not far behind the back
    finishArm(arm, q);
    const sink = Math.max(0, (arm.side === 1 ? leftLimb : rightLimb).deepest(body) - OVERLAP_FREE);
    return wristCost(anatomyOf(arm)) + 6 * high + 4 * behind + OVERLAP_WEIGHT * sink;
  }

  /**
   * Places the hand at `target` with world rotation `q`: searches the elbow's swing about the shoulder→hand line
   * for the least unnatural arm, only inside the swing an elbow has (ELBOW_IN across the chest to ELBOW_OUT out to
   * the side), the forearm taking most of the hand's twist (it pronates).
   */
  function solveArm(arm: Arm, target: Vector3, q: Quaternion) {
    const lo0 = -ELBOW_IN * DEG;
    const hi0 = ELBOW_OUT * DEG;
    const n = Math.ceil((hi0 - lo0) / ELBOW_STEP);
    const step = (hi0 - lo0) / n;
    /** Cost with the elbow swung `out` radians from its natural hang (+ out to the side). */
    const at = (out: number) => {
      tryElbow(arm, target, out * arm.side);
      return armCost(arm, q);
    };
    let best = 0;
    let bestCost = Infinity;
    for (let i = 0; i <= n; i++) {
      const a = lo0 + i * step;
      const c = at(a);
      if (c < bestCost) [best, bestCost] = [a, c];
    }
    // Golden-section refine around the best sample, still inside the range.
    let lo = Math.max(lo0, best - step);
    let hi = Math.min(hi0, best + step);
    const g = (Math.sqrt(5) - 1) / 2;
    for (let it = 0; it < 8; it++) {
      const m1 = hi - g * (hi - lo);
      const m2 = lo + g * (hi - lo);
      if (at(m1) < at(m2)) hi = m2;
      else lo = m1;
    }
    tryElbow(arm, target, ((lo + hi) / 2) * arm.side);
    finishArm(arm, q);
  }
  const sword = s.props.sword;
  let lastPose: Pose | null = null;
  let rightTarget: Vector3 | null = null;

  /** Left arm by IK so the sword (rigid in the left palm) lands where the pose says. */
  function placeSword(pose: Pose) {
    props.swordMatrixFor(pose.sword, mSword);
    mHand.copy(sword.matrix).invert().premultiply(mSword);
    mHand.decompose(pHand, qHand, sTmp);
    solveArm(leftArm, pHand, qHand);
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
    solveArm(rightArm, pFk, qFk);
  }

  const bodyMeshes: SkinnedMesh[] = [];
  s.root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && m !== s.swordMesh && m !== s.scabbardMesh) bodyMeshes.push(m);
  });
  // The body's volume, measured in the base pose before any pose moves it.
  const bodyBones = new Set<Bone>(BODY_BONES.map((k) => s.bones[k]));
  const body = createBodyVolume(bodyMeshes, (b) => bodyBones.has(b), s.root);
  /** Every vertex of each arm, as (mesh, index), for the exact overlap measure. */
  const armVertices = (re: RegExp) => {
    const out: [SkinnedMesh, number][] = [];
    for (const m of bodyMeshes) {
      for (let i = 0; i < m.geometry.attributes.position.count; i++) if (re.test(dominantBone(m, i).name)) out.push([m, i]);
    }
    return out;
  };
  /** Vertex sets of a hand: per digit (all, last joint), and the palm. */
  const handVertices = (hand: Bone) => {
    const digit = (b: Bone) => {
      for (let p: Object3D | null = b; p && p !== hand; p = p.parent) {
        const m = /Digit(\d)1_/.exec(p.name);
        if (m && p.parent === hand) return Number(m[1]) - 1;
      }
      return -1;
    };
    const digits: [SkinnedMesh, number][][] = [[], [], [], [], []];
    const tips: [SkinnedMesh, number][][] = [[], [], [], [], []];
    const palm: [SkinnedMesh, number][] = [];
    for (const m of bodyMeshes) {
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        const b = dominantBone(m, i);
        if (b === hand) palm.push([m, i]);
        const d = digit(b);
        if (d < 0) continue;
        digits[d].push([m, i]);
        if (/Digit\d3_/.test(b.name)) tips[d].push([m, i]);
      }
    }
    return { digits, tips, palm };
  };
  const leftHandVerts = handVertices(lHand);
  const rightHandVerts = handVertices(rHand);
  function handGrip(h: ReturnType<typeof handVertices>): HandGrip {
    const surface = props.handleSurface();
    /** Nearest approach of a vertex set to the handle surface (negative: inside it). */
    const gap = (verts: [SkinnedMesh, number][]) => {
      const v = new Vector3();
      let best = Infinity;
      for (const [m, i] of verts) {
        m.getVertexPosition(i, v);
        m.localToWorld(v);
        best = Math.min(best, surface(v));
      }
      return best;
    };
    // Along the handle, in metres from the tsuba: the hand's nearest and farthest vertices.
    const tsuba = props.tsubaWorld(new Vector3());
    const axis = props.pommelWorld(new Vector3()).sub(tsuba).normalize();
    const v = new Vector3();
    let near = Infinity;
    let far = -Infinity;
    for (const verts of [...h.digits, h.palm]) {
      for (const [m, i] of verts) {
        m.getVertexPosition(i, v);
        m.localToWorld(v);
        const t = v.sub(tsuba).dot(axis);
        near = Math.min(near, t);
        far = Math.max(far, t);
      }
    }
    return {
      digits: h.digits.map(gap),
      tips: h.tips.map(gap),
      palm: gap(h.palm),
      ends: [near - props.guardBack, props.gripLength - far],
    };
  }
  // The fingers, learned from the authored hold while the rig still stands in its base frame.
  const leftFingers = createFingers(lHand, bodyMeshes);
  const rightFingers = createFingers(rHand, bodyMeshes);
  const keyTsuba = new Vector3();
  const keyPommel = new Vector3();
  const keyEdge = new Vector3();
  const vKey = new Vector3();
  const mKey = new Matrix4();
  const leftArmVerts = armVertices(LEFT_ARM_BONE);
  const rightArmVerts = armVertices(RIGHT_ARM_BONE);
  // Sparse rigid samples of each arm for the solver (the exact measure above is too slow to run per elbow trial).
  const leftLimb = sampleLimb(bodyMeshes, (b) => LEFT_ARM_BONE.test(b.name), lUpperArm, SHOULDER_ZONE, LIMB_VOXEL);
  const rightLimb = sampleLimb(bodyMeshes, (b) => RIGHT_ARM_BONE.test(b.name), rUpperArm, SHOULDER_ZONE, LIMB_VOXEL);
  /** Deepest skinned vertex of an arm inside the body, outside the shoulder zone; `hits` collects deeper than `min`. */
  function armOverlap(verts: [SkinnedMesh, number][], shoulder: Bone, hits?: Vector3[], min = 0): number {
    shoulder.getWorldPosition(vS);
    let best = -Infinity;
    const v = new Vector3();
    for (const [m, i] of verts) {
      m.getVertexPosition(i, v);
      m.localToWorld(v);
      if (v.distanceTo(vS) < SHOULDER_ZONE) continue;
      const d = body.depth(v);
      if (hits && d > min) hits.push(v.clone());
      best = Math.max(best, d);
    }
    return best;
  }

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

  /** Angle between the right hand and the left hand reflected across the blade's spine-edge plane. */
  function mirrorError(): number {
    props.swordSegment(vA, vB);
    const along = vB.sub(vA).normalize();
    const side = props.edgeDirection(vC).cross(along).normalize();
    const reflect = mMirror.set(
      1 - 2 * side.x * side.x, -2 * side.x * side.y, -2 * side.x * side.z, 0,
      -2 * side.y * side.x, 1 - 2 * side.y * side.y, -2 * side.y * side.z, 0,
      -2 * side.z * side.x, -2 * side.z * side.y, 1 - 2 * side.z * side.z, 0,
      0, 0, 0, 1,
    );
    mRot.makeRotationFromQuaternion(lHand.getWorldQuaternion(qA)).premultiply(reflect).multiply(PALM_MIRROR);
    qB.setFromRotationMatrix(mRot);
    return qB.angleTo(rHand.getWorldQuaternion(qA));
  }

  /** [swing, twist] of a hand against its rest angle relative to the forearm, split about the forearm's axis. */
  function wristParts(hand: Bone, rest: Quaternion): [number, number] {
    qA.copy(hand.quaternion).multiply(qB.copy(rest).invert()); // change, in the forearm's space
    vA.copy(hand.position).normalize(); // forearm axis, in the forearm's space
    const proj = qA.x * vA.x + qA.y * vA.y + qA.z * vA.z;
    qB.set(vA.x * proj, vA.y * proj, vA.z * proj, qA.w).normalize(); // twist
    const twist = 2 * Math.acos(Math.min(1, Math.abs(qB.w)));
    const swing = qA.angleTo(qB);
    return [swing, twist];
  }

  return {
    props,
    fingerBends: () => ({ left: leftFingers.bends(), right: rightFingers.bends() }),
    overlapPoints(minDepth) {
      s.root.updateMatrixWorld(true);
      body.refresh();
      const hits: Vector3[] = [];
      armOverlap(leftArmVerts, lUpperArm, hits, minDepth);
      armOverlap(rightArmVerts, rUpperArm, hits, minDepth);
      return hits;
    },
    report(opts = {}) {
      if (!lastPose) throw new Error('report() before any pose was applied');
      s.root.updateMatrixWorld(true);
      const rightHandError = rightTarget ? rHand.getWorldPosition(vA).distanceTo(rightTarget) : 0;
      props.swordSegment(vA, vB);
      const g = lastPose.sword.guard;
      const swordError = vA.distanceTo(s.root.localToWorld(vC.set(g[0], g[1], g[2])));
      const start = vC.subVectors(vB, vA).setLength(GUARD_SKIP).add(vA);
      const bladeClearance = opts.clearance === false ? Number.NaN : bodyGap(new Line3(start.clone(), vB.clone()));
      s.root.getWorldQuaternion(qRoot).invert();
      const edge = props.edgeDirection(new Vector3()).applyQuaternion(qRoot).toArray() as [number, number, number];
      const blade = vB.clone().sub(vA).normalize().applyQuaternion(qRoot).toArray() as [number, number, number];
      const towardPommel = vA.clone().sub(vB).normalize();
      const tsuba = props.tsubaWorld(new Vector3());
      const behind = (hand: Object3D) => fist(hand).sub(tsuba).dot(towardPommel);
      const handsBehindGuard: [number, number] = [behind(lHand), behind(rHand)];
      const wristBend = (Math.max(lHand.quaternion.angleTo(lHandBase), rHand.quaternion.angleTo(rHandBase)) * 180) / Math.PI;
      const gripMirror = lastPose.gripHandle >= 0.99 ? mirrorError() / DEG : null;
      const [ls, lt] = wristParts(lHand, lHandStraight);
      const [rs, rt] = wristParts(rHand, rHandStraight);
      body.refresh();
      const armInBody: [number, number] = [armOverlap(leftArmVerts, lUpperArm), armOverlap(rightArmVerts, rUpperArm)];
      // His face: what of the arms or the blade lies in the window ahead of it.
      const inFace = (w: Vector3) => {
        s.root.worldToLocal(vD.copy(w));
        return Math.abs(vD.x) < FACE_WINDOW.halfWidth && vD.y > FACE_WINDOW.y[0] && vD.y < FACE_WINDOW.y[1] && vD.z > FACE_WINDOW.z[0] && vD.z < FACE_WINDOW.z[1];
      };
      let faceCover = 0;
      for (const [m, i] of [...leftArmVerts, ...rightArmVerts]) {
        m.getVertexPosition(i, vW);
        if (inFace(m.localToWorld(vW))) faceCover++;
      }
      const bladeLength = vA.distanceTo(vB);
      for (let d = 0; d <= bladeLength; d += 0.02) if (inFace(vW.lerpVectors(vA, vB, d / bladeLength))) faceCover++;
      const pommel = props.pommelWorld(new Vector3());
      let handleInBody = -Infinity;
      const steps = Math.ceil(tsuba.distanceTo(pommel) / 0.01);
      for (let i = 0; i <= steps; i++) handleInBody = Math.max(handleInBody, body.depth(vC.lerpVectors(tsuba, pommel, i / steps)));
      return {
        rightHandError,
        swordError,
        bladeClearance,
        edge,
        blade,
        handsBehindGuard,
        wristBend,
        faceYaw: faceYaw() / DEG,
        gripMirror,
        wristSwing: Math.max(ls, rs) / DEG,
        wristTwist: Math.max(lt, rt) / DEG,
        wrists: { left: [ls / DEG, lt / DEG], right: [rs / DEG, rt / DEG] },
        armInBody,
        handleInBody,
        handleLength: tsuba.distanceTo(pommel),
        gripLength: props.gripLength,
        faceCover,
        elbowSwing: [swingOf(leftArm), swingOf(rightArm)],
        anatomy: { left: anatomyOf(leftArm), right: anatomyOf(rightArm) },
        grip: {
          left: handGrip(leftHandVerts),
          right: lastPose.gripHandle >= 0.99 ? handGrip(rightHandVerts) : null,
        },
      };
    },
    apply(pose) {
      lastPose = pose;
      for (const b of base) {
        b.bone.position.copy(b.p);
        b.bone.quaternion.copy(b.q);
        b.bone.scale.copy(b.sc);
      }
      s.root.rotation.y = pose.yaw * DEG;
      // The hand holds the sheathed sword the model's way and turns to the fencing grip as the blade comes out.
      props.setGrip(pose.grip);
      s.root.updateMatrixWorld(true);
      for (const key of order) {
        const r = pose.bones[key];
        if (!r) continue;
        for (let i = 0; i < 3; i++) if (r[i] !== 0) rotateInCharacterSpace(s.bones[key], s.root, AXES[i], r[i] * DEG);
      }
      s.root.updateMatrixWorld(true);
      lookAhead();
      body.refresh(); // the body is posed: the arms are solved around it
      placeSword(pose);
      props.scabbardWorld(pose.sayaPull, scab);
      gripRightHand(pose, scab);
      props.placeScabbard(scab);
      // Fingers close round the handle: the left as the sword turns into the fencing grip (the sheathed hold is
      // the model's own), the right as it moves from the scabbard onto the handle.
      const smooth = (k: number) => {
        const t = Math.min(1, Math.max(0, k));
        return t * t * (3 - 2 * t);
      };
      const surface = props.handleSurface();
      props.tsubaWorld(keyTsuba);
      props.pommelWorld(keyPommel);
      keyEdge.copy(keyTsuba).add(props.edgeDirection(keyEdge).multiplyScalar(0.1));
      /** Where the handle lies seen from a hand: while it does not move in the hand, the closing is reused. */
      const keyFor = (hand: Object3D) => {
        const inv = mKey.copy(hand.matrixWorld).invert();
        return [keyTsuba, keyPommel, keyEdge].flatMap((v) => vKey.copy(v).applyMatrix4(inv).toArray());
      };
      leftFingers.wrap(surface, smooth(pose.grip), keyFor(lHand));
      const ws = Math.max(0, pose.gripScabbard);
      const wh = Math.max(0, pose.gripHandle);
      rightFingers.wrap(surface, ws + wh > 0 ? Math.min(1, ws + wh) * smooth(wh / (ws + wh)) : 0, keyFor(rHand));
    },
  };
}
