import { Bone, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { dominantBone } from './bodyVolume';

/** A finger closes until its pad is this close to the surface it wraps (metres): skin on the wrap, not sunk in. */
export const FINGER_CONTACT = 0.002;
const DEG = Math.PI / 180;
/** Step of the closing sweep (the joint turns this much per step), then a bisection. */
const STEP = 5 * DEG;
const BISECT = 5;
/** Bend range of each finger joint from straight, degrees: knuckle, middle, last. */
const FINGER_RANGE: [number, number][] = [[-10, 95], [0, 110], [0, 90]];
/**
 * Thumb: the root (a ball joint that swings the thumb across the palm, about the axis of its own authored turn)
 * opens well back from its authored angle or closes a little past it; the two hinges bend from slightly back to over.
 */
const THUMB_ROOT: [number, number] = [-60, 25];
const THUMB_RANGE: [number, number][] = [[0, 0], [-30, 70], [-30, 80]];
/**
 * A phalanx's outer part is its pad: vertices further out than this share of its length. The pad stops its joint
 * at FINGER_CONTACT off the surface; the inner part (the root at the joint, which starts against the handle when
 * the palm is seated on it) may lie on the surface and stops its joint only once ROOT_SINK deep.
 */
const PAD_FROM = 0.4;
export const ROOT_SINK = 0.003;
/**
 * The surface's gap changes at most this fast per metre moved (a true distance would be 1; the handle's oval,
 * ringed map a little more): a phalanx whose bounding sphere's centre is further off than this times its radius
 * cannot touch, and its vertices are not tested.
 */
const GAP_SLOPE = 1.25;
/** Below this the authored turn of a joint is too small to read an axis from, radians. */
const MIN_TURN = 6 * DEG;
/** Every finger's middle and last joint must hinge within this of the common axis, or the rig is not understood. */
const HINGE_TOLERANCE = 15 * DEG;

interface Joint {
  bone: Bone;
  /** Authored local rotation. */
  base: Quaternion;
  /** Bend axis in the joint's local space (after its parent's turn). */
  axis: Vector3;
  /** Authored bend about `axis` from the straight bind pose, and the allowed range, radians. */
  flex0: number;
  lo: number;
  hi: number;
  /** The phalanx's pad and its root: its outer and inner vertices, in the joint's space. */
  points: Vector3[];
  root: Vector3[];
  /** Bounding sphere of all its vertices: centre in the joint's space, radius in metres. */
  centre: Vector3;
  radius: number;
  wrapped: Quaternion;
  bend: number;
}

export interface Fingers {
  /**
   * Closes every finger and the thumb round a surface (`surface` gives metres from it, negative inside) and blends
   * them from the authored curl by `weight` (0 leaves the hand as authored). A digit closes from the knuckle out,
   * each joint until its phalanx (or one beyond it) touches. `key` is the surface's frame seen from the hand: the
   * same key as last time reuses the last closing.
   */
  wrap(surface: (p: Vector3) => number, weight: number, key?: number[]): void;
  /** Per digit (thumb first), per joint: the bend from straight the last closing chose, degrees (for authoring). */
  bends(): number[][];
}

/** A bone's local rotation in the bind pose, from any skinned mesh that carries it and its parent. */
function bindLocal(meshes: SkinnedMesh[], b: Bone): Quaternion {
  const m = meshes.find((x) => x.skeleton.bones.includes(b) && x.skeleton.bones.includes(b.parent as Bone));
  if (!m) throw new Error(`no mesh carries ${b.name} and its parent`);
  const world = (x: Bone) => m.skeleton.boneInverses[m.skeleton.bones.indexOf(x)].clone().invert();
  const q = new Quaternion();
  world(b.parent as Bone).invert().multiply(world(b)).decompose(new Vector3(), q, new Vector3());
  return q;
}

/** Angle and axis of a rotation, the angle in [0, π]. */
function angleAxis(q: Quaternion): { angle: number; axis: Vector3 } {
  const w = q.w < 0 ? -q.w : q.w;
  const s = q.w < 0 ? -1 : 1;
  const sin = Math.sqrt(Math.max(0, 1 - w * w));
  return {
    angle: 2 * Math.acos(Math.min(1, w)),
    axis: sin > 1e-6 ? new Vector3((s * q.x) / sin, (s * q.y) / sin, (s * q.z) / sin) : new Vector3(),
  };
}

/** The part of a rotation about `axis` (swing-twist), as an angle in (-π, π]. */
function twistAbout(q: Quaternion, axis: Vector3): number {
  return 2 * Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w);
}

const qA = new Quaternion();
const vA = new Vector3();

/**
 * The fingers of one hand (call while the rig stands in its base frame). The rig's fingers hinge about one local
 * axis, read from the authored curl of their middle and last joints; a joint bends from its authored turn about
 * that hinge, so its authored spread and twist are kept and only the curl changes.
 */
export function createFingers(hand: Bone, meshes: SkinnedMesh[]): Fingers {
  const roots = hand.children
    .filter((c): c is Bone => (c as Bone).isBone && /Digit\d1_/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (roots.length !== 5) throw new Error(`expected 5 digits on ${hand.name}, found ${roots.length}`);
  const chains = roots.map((root) => {
    const chain: Bone[] = [root];
    for (let k = 2; k <= 3; k++) {
      const next = chain[k - 2].children.find((c) => (c as Bone).isBone && new RegExp(`Digit\\d${k}_`).test(c.name));
      if (!next) throw new Error(`digit ${root.name} has no joint ${k}`);
      chain.push(next as Bone);
    }
    return chain.map((bone) => {
      const bind = bindLocal(meshes, bone);
      return { bone, bind, rel: bind.clone().invert().multiply(bone.quaternion) };
    });
  });

  // The hinge: the authored turns of the fingers' middle and last joints, weighted by how far each turns.
  const hinge = new Vector3();
  const turns = chains.slice(1).flatMap((c) => c.slice(1)).map((j) => angleAxis(j.rel)).filter((t) => t.angle >= MIN_TURN);
  if (turns.length === 0) throw new Error(`${hand.name}'s fingers are straight in the authored hold: no hinge to read`);
  for (const t of turns) hinge.addScaledVector(t.axis, (t.axis.dot(turns[0].axis) < 0 ? -1 : 1) * t.angle);
  hinge.normalize();
  for (const t of turns) {
    if (Math.acos(Math.min(1, Math.abs(t.axis.dot(hinge)))) > HINGE_TOLERANCE) {
      throw new Error(`${hand.name}: a finger joint turns about (${t.axis.toArray().map((x) => x.toFixed(2))}), off the hinge`);
    }
  }
  // Point the hinge so a positive turn curls the fingers (the way the authored hold curls them).
  if (turns.reduce((sum, t) => sum + t.axis.dot(hinge) * t.angle, 0) < 0) hinge.negate();

  const digits: Joint[][] = chains.map((chain, d) =>
    chain.map(({ bone, rel }, k) => {
      const thumb = d === 0;
      let axis = hinge.clone();
      let range = thumb ? THUMB_RANGE[k] : FINGER_RANGE[k];
      if (thumb && k === 0) {
        const own = angleAxis(rel);
        if (own.angle >= MIN_TURN) axis = own.axis;
      }
      const flex0 = twistAbout(rel, axis);
      if (thumb && k === 0) range = [flex0 / DEG + THUMB_ROOT[0], flex0 / DEG + THUMB_ROOT[1]];
      // The pad: vertices skinned mostly to this phalanx, beyond PAD_FROM of its length from the joint.
      bone.updateWorldMatrix(true, false);
      const inv = bone.matrixWorld.clone().invert();
      const all: Vector3[] = [];
      for (const m of meshes) {
        if (!m.skeleton.bones.includes(bone)) continue;
        for (let i = 0; i < m.geometry.attributes.position.count; i++) {
          if (dominantBone(m, i) !== bone) continue;
          m.getVertexPosition(i, vA);
          m.localToWorld(vA);
          all.push(vA.clone().applyMatrix4(inv));
        }
      }
      if (all.length === 0) throw new Error(`no skin on ${bone.name}`);
      // Length direction: from the joint toward the next one, or for the last phalanx its parent's direction.
      const child = bone.children.find((c) => (c as Bone).isBone);
      const along = (child ? child.position.clone() : (bone.position.clone() as Vector3)).normalize();
      const reach = Math.max(...all.map((p) => p.dot(along)));
      const centre = all.reduce((c, p) => c.add(p), new Vector3()).divideScalar(all.length);
      const scale = bone.matrixWorld.getMaxScaleOnAxis();
      return {
        bone,
        base: bone.quaternion.clone(),
        axis,
        flex0,
        lo: range[0] * DEG,
        hi: range[1] * DEG,
        points: all.filter((p) => p.dot(along) > PAD_FROM * reach),
        root: all.filter((p) => p.dot(along) <= PAD_FROM * reach),
        centre,
        radius: Math.max(...all.map((p) => p.distanceTo(centre))) * scale,
        wrapped: bone.quaternion.clone(),
        bend: flex0,
      };
    }),
  );

  const setBend = (j: Joint, theta: number) => {
    j.bone.quaternion.copy(j.base).multiply(qA.setFromAxisAngle(j.axis, theta - j.flex0));
  };
  /**
   * Whether a phalanx from `from` out stops its joint with the digit at `theta`: its pad within FINGER_CONTACT of
   * the surface, or its root ROOT_SINK deep in it. A phalanx whose bounding sphere is clear is not looked into.
   */
  const touches = (joints: Joint[], theta: number[], from: number, surface: (p: Vector3) => number) => {
    joints.forEach((j, k) => setBend(j, theta[k]));
    joints[0].bone.updateMatrixWorld(true);
    for (let k = from; k < joints.length; k++) {
      const j = joints[k];
      const m = j.bone.matrixWorld;
      if (surface(vA.copy(j.centre).applyMatrix4(m)) - GAP_SLOPE * j.radius > FINGER_CONTACT) continue;
      for (const p of j.points) if (surface(vA.copy(p).applyMatrix4(m)) <= FINGER_CONTACT) return true;
      for (const p of j.root) if (surface(vA.copy(p).applyMatrix4(m)) <= -ROOT_SINK) return true;
    }
    return false;
  };

  /**
   * Closes a digit from the knuckle out: each joint turns, the joints beyond it held at their most open, until its
   * own phalanx or one beyond it touches. Held straight beyond a phalanx that touches a convex handle, the rest of
   * the digit stays clear of it, so each joint in turn lays its phalanx on the handle.
   */
  const close = (joints: Joint[], surface: (p: Vector3) => number) => {
    const n = joints.length;
    const theta = joints.map((j) => j.lo);
    for (let k = 0; k < n; k++) {
      const j = joints[k];
      const at = (t: number) => {
        theta[k] = t;
        return touches(joints, theta, k, surface);
      };
      if (at(j.lo)) {
        theta[k] = j.lo;
        continue;
      }
      let open = j.lo;
      let shut = NaN;
      for (let t = j.lo + STEP; ; t += STEP) {
        const step = Math.min(t, j.hi);
        if (at(step)) {
          shut = step;
          break;
        }
        open = step;
        if (step >= j.hi) break;
      }
      if (!Number.isNaN(shut)) {
        for (let it = 0; it < BISECT; it++) {
          const mid = (open + shut) / 2;
          if (at(mid)) shut = mid;
          else open = mid;
        }
      }
      theta[k] = open;
    }
    joints.forEach((j, k) => {
      setBend(j, theta[k]);
      j.wrapped.copy(j.bone.quaternion);
      j.bend = theta[k];
    });
  };

  let lastKey: number[] | null = null;
  return {
    wrap(surface, weight, key) {
      if (weight <= 0) return;
      const same = key && lastKey && key.length === lastKey.length && key.every((x, i) => Math.abs(x - lastKey![i]) < 1e-4);
      if (!same) {
        for (const joints of digits) close(joints, surface);
        lastKey = key ? key.slice() : null;
      }
      for (const joints of digits) {
        for (const j of joints) {
          if (weight >= 1) j.bone.quaternion.copy(j.wrapped);
          else j.bone.quaternion.slerpQuaternions(j.base, j.wrapped, weight);
        }
      }
      hand.updateMatrixWorld(true);
    },
    bends() {
      return digits.map((joints) => joints.map((j) => j.bend / DEG));
    },
  };
}
