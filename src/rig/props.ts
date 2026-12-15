import { Box3, Matrix4, Quaternion, SkinnedMesh, Vector3, type Bone } from 'three';
import type { Samurai } from '../scene/samurai';
import { dominantBone } from './bodyVolume';
import { createFingers } from './fingers';
import { swordDirection, type SwordSpec } from './poses';

export type GripKind = 'scabbard' | 'handle';

export interface Props {
  /** Computes and places the scabbard in one go. */
  apply(sayaPull: number): void;
  /** World transform the scabbard should have; independent of where the right hand currently is. */
  scabbardWorld(sayaPull: number, out: Matrix4): Matrix4;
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
  /** World position of the tsuba (the sword's widest cross-section), on the sword's long axis. */
  tsubaWorld(out: Vector3): Vector3;
  /** World position of the pommel end of the handle. */
  pommelWorld(out: Vector3): Vector3;
  /** Radius of the handle's wrapped grip (between the tsuba and the pommel cap), metres. */
  readonly handleRadius: number;
  /** Length of the wrapped grip, from the tsuba to where the pommel cap begins, metres. */
  readonly gripLength: number;
  /** From the tsuba to its back face, where the grip begins, metres. */
  readonly guardBack: number;
  /**
   * The handle's surface as the sword stands now: a function giving the distance (metres) from a world point to
   * it, using the handle's own cross-section (not round): negative inside. Beyond either end, the distance past
   * that end counts too. Ask again after the sword moves.
   */
  handleSurface(): (world: Vector3) => number;
  /**
   * Seats the sword in the left palm: 0 = the model's own hold (right for the sheathed sword at the hip),
   * 1 = the fencing grip (edge toward the fingers, handle diagonal). The hand turns on the handle between them.
   */
  setGrip(fencing: number): void;
}

/**
 * Two hands on the handle: the right (bottom) fist holds the far end of the grip — a katana's bottom hand holds
 * the end of the handle, which leaves none of it to poke back into him. Its middle starts this far short of the
 * pommel cap (metres); the hand then slides until its closed fingers end GUARD_CLEARANCE short of the cap.
 */
export const RIGHT_FIST_BEFORE_CAP = 0.045;
/** Where the left fist sits on the handle once the blade is out: this far behind the tsuba, metres. */
export const LEFT_FIST_BEHIND_GUARD = 0.07;
/** In the fencing grip the handle lies this far off each palm's nearest vertex (just touching), metres. */
export const PALM_CONTACT = 0.001;
/** Each hand's nearest vertex stays this far off the tsuba's back face and the pommel cap, metres. */
export const GUARD_CLEARANCE = 0.004;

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

/**
 * Where the tsuba sits along the sword's long axis, as a fraction from the tip (0) to the pommel end (1): the
 * middle of the widest cross-section, away from both ends (a curved blade's tip strays off the axis too).
 */
function tsubaFraction(mesh: SkinnedMesh): number {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const box = g.boundingBox as Box3;
  const c = box.getCenter(new Vector3());
  const len = box.max.y - box.min.y;
  const pos = g.getAttribute('position');
  const samples: [number, number][] = [];
  let widest = 0;
  let at = -1;
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - box.min.y) / len;
    const r = Math.hypot(pos.getX(i) - c.x, pos.getZ(i) - c.z);
    samples.push([t, r]);
    if (t > 0.3 && t < 0.9 && r > widest) [widest, at] = [r, t];
  }
  if (at < 0) throw new Error(`no cross-section found along ${mesh.name}`);
  let sum = 0;
  let n = 0;
  for (const [t, r] of samples) if (Math.abs(t - at) < 0.03 && r > 0.85 * widest) (sum += t), n++;
  return sum / n;
}

/** Angular bins of the handle's surface map, and the length of one ring of it (metres). */
const PROFILE_BINS = 36;
const RING = 0.005;

/**
 * The handle's surface (tsuba, wrapped grip, pommel cap) in the sword bone's space, as a map of radius from the
 * tsuba→pommel axis by position along it and angle around it (from `ref`, a direction across the axis). The mesh
 * has few rings (its grip is long straight quads), so empty cells are filled around each ring, then along the axis.
 * Also: the grip's radius, and where the pommel cap begins (first ring past the middle 20 % wider than the grip).
 */
function handleProfile(mesh: SkinnedMesh, bone: Bone, tsuba: Vector3, pommel: Vector3, ref: Vector3, toLocal: number) {
  const i = mesh.skeleton.bones.indexOf(bone);
  const toBone = new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[i], mesh.bindMatrix);
  const axis = pommel.clone().sub(tsuba);
  const len = axis.length();
  axis.divideScalar(len);
  const e = ref.clone().projectOnPlane(axis).normalize();
  const f = new Vector3().crossVectors(axis, e);
  const ring = RING * toLocal;
  const rings = Math.max(2, Math.ceil(len / ring));
  const cells: number[][][] = Array.from({ length: rings }, () => Array.from({ length: PROFILE_BINS }, () => []));
  const pos = mesh.geometry.attributes.position;
  const v = new Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).applyMatrix4(toBone).sub(tsuba);
    const along = v.dot(axis);
    if (along < -ring || along > len + ring) continue;
    v.addScaledVector(axis, -along);
    const a = Math.atan2(v.dot(f), v.dot(e));
    const ti = Math.min(rings - 1, Math.max(0, Math.floor(along / ring)));
    cells[ti][Math.floor(((a + Math.PI) / (2 * Math.PI)) * PROFILE_BINS) % PROFILE_BINS].push(v.length());
  }
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
  const radius: number[][] = cells.map((row) => row.map((c) => (c.length ? median(c) : NaN)));
  const filled = radius.map((row) => row.some((r) => !Number.isNaN(r)));
  if (filled.filter(Boolean).length < 2) throw new Error(`too few rings on ${mesh.name}'s handle`);
  // Around each measured ring: an empty angle takes the straight-line mix of its nearest measured neighbours.
  for (const row of radius.filter((_, ti) => filled[ti])) {
    const known = row.map((r, a) => [a, r] as const).filter(([, r]) => !Number.isNaN(r));
    for (let a = 0; a < PROFILE_BINS; a++) {
      if (!Number.isNaN(row[a])) continue;
      let lo = known[known.length - 1];
      let hi = known[0];
      for (const k of known) {
        if (k[0] < a) lo = k;
        else {
          hi = k;
          break;
        }
      }
      const span = (hi[0] - lo[0] + PROFILE_BINS) % PROFILE_BINS || PROFILE_BINS;
      const t = ((a - lo[0] + PROFILE_BINS) % PROFILE_BINS) / span;
      row[a] = lo[1] * (1 - t) + hi[1] * t;
    }
  }
  // Along the axis: an empty ring takes the straight-line mix of the nearest measured rings either side.
  const measured = filled.map((f, ti) => (f ? ti : -1)).filter((ti) => ti >= 0);
  for (let ti = 0; ti < rings; ti++) {
    if (filled[ti]) continue;
    const below = [...measured].reverse().find((m) => m < ti) ?? measured[0];
    const above = measured.find((m) => m > ti) ?? measured[measured.length - 1];
    const t = above === below ? 0 : (ti - below) / (above - below);
    radius[ti] = radius[below].map((r, a) => r * (1 - t) + radius[above][a] * t);
  }
  // The grip's radius (the widest point of each measured ring, middle stretch), and where the cap begins.
  const widest = (ti: number) => Math.max(...cells[ti].flat(), 0);
  const middle = measured.filter((ti) => ti * ring > 0.1 * len && ti * ring < 0.6 * len).map(widest);
  const grip = middle.length ? median(middle) : median(measured.map(widest));
  const capRing = measured.find((ti) => ti * ring > 0.5 * len && widest(ti) > 1.2 * grip);
  const capStart = capRing === undefined ? len : capRing * ring;
  // The tsuba's back face: the last measured ring, from the tsuba on, still 30 % wider than the grip, plus a ring.
  let guardBack = 0;
  for (const ti of measured) {
    if (ti * ring > 0.25 * len) break;
    if (widest(ti) > 1.3 * grip) guardBack = (ti + 1) * ring;
  }
  return { axis, e, f, len, ring, radius, grip, capStart, guardBack };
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

/** How far the handle runs diagonally across the palm (0 = square across it, as the model has it), degrees. */
export const GRIP_DIAGONAL_DEG = 30;

export interface PropsOptions {
  gripDiagonalDeg?: number;
}

/** Must be created while the samurai is in its base (sheathed, two-hand) pose with matrices up to date. */
export function createProps(s: Samurai, opts: PropsOptions = {}): Props {
  const { sword, scabbard } = s.props;
  const pelvis = s.bones.pelvis;
  // Measure from the model's own grip, whatever an earlier rig did to the sword bone.
  const ownGrip = (sword.userData.ownGrip as Matrix4 | undefined) ?? sword.matrix.clone();
  sword.userData.ownGrip = ownGrip;
  ownGrip.decompose(sword.position, sword.quaternion, sword.scale);
  s.root.updateMatrixWorld(true);

  // Sword: tip at the low end of the source mesh, pommel at the high end.
  const swordEnds = propEnds(s.swordMesh, sword);
  const tipLocal = swordEnds.low;
  // The guard is the tsuba: the blade runs from it to the tip, the handle from it to the pommel.
  const tsubaLocal = tipLocal.clone().lerp(swordEnds.high, tsubaFraction(s.swordMesh));
  const guardLocal = tsubaLocal;
  const bladeLocal = guardLocal.distanceTo(tipLocal);
  const bladeWorld = guardLocal.clone().applyMatrix4(sword.matrixWorld).distanceTo(tipLocal.clone().applyMatrix4(sword.matrixWorld));
  const towardTip = tipLocal.clone().sub(guardLocal).normalize();

  // The scabbard's own axis (mouth → tip end), in its local frame: the blade's direction while sheathed.
  const scabbardAxis = towardTip
    .clone()
    .transformDirection(scabbard.matrixWorld.clone().invert().multiply(sword.matrixWorld));

  // Hip anchor: where the model itself carries the scabbard at rest (right hip — this samurai draws left-handed),
  // held relative to the pelvis so it rides along with the hips.
  const H = pelvis.matrixWorld.clone().invert().multiply(scabbard.matrixWorld);

  // Sword frame in bone space: blade direction, edge, and their cross product.
  const edgeLocal = edgeInBoneSpace(s.swordMesh, sword, guardLocal, tipLocal);
  const toLocal = bladeLocal / bladeWorld; // metres → sword-local units
  // The handle's cross-section, and the distance from a sword-space point to its surface (sword-local units).
  const profile = handleProfile(s.swordMesh, sword, tsubaLocal, swordEnds.high, edgeLocal, toLocal);
  const vGap = new Vector3();
  const gapLocal = (p: Vector3, gripOnly = false): number => {
    vGap.copy(p).sub(tsubaLocal);
    const along = vGap.dot(profile.axis);
    if (gripOnly && (along < profile.guardBack || along > profile.capStart)) return Infinity;
    const t = Math.min(profile.len, Math.max(0, along));
    vGap.addScaledVector(profile.axis, -along);
    const a = Math.atan2(vGap.dot(profile.f), vGap.dot(profile.e));
    const row = profile.radius[Math.min(profile.radius.length - 1, Math.floor(t / profile.ring))];
    const radial = vGap.length() - row[Math.floor(((a + Math.PI) / (2 * Math.PI)) * PROFILE_BINS) % PROFILE_BINS];
    const past = Math.abs(along - t);
    return past > 0 ? Math.hypot(Math.max(0, radial), past) : radial;
  };
  /** A hand's palm vertices (those mostly skinned to the palm bone), in the palm's own space. */
  const palmPoints = (hand: Bone): Vector3[] => {
    const pts: Vector3[] = [];
    const v = new Vector3();
    for (const m of s.meshes) {
      if (m === s.swordMesh || m === s.scabbardMesh || !m.skeleton.bones.includes(hand)) continue;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) if (dominantBone(m, i) === hand) pts.push(toBoneSpace(m, hand, v.fromBufferAttribute(pos, i)));
    }
    if (pts.length < 8) throw new Error(`too few palm vertices on ${hand.name}`);
    return pts;
  };
  /**
   * Moves the handle across the palm, along the line from the handle to the palm's middle, until the palm's
   * nearest vertex sits PALM_CONTACT off its surface. `palmToSword` maps palm space into sword space; returns the
   * correction as a translation in sword space, to premultiply.
   */
  const seatOnPalm = (palm: Vector3[], palmToSword: Matrix4): Matrix4 => {
    const shift = new Vector3();
    const q = new Vector3();
    const centre = new Vector3();
    for (let it = 0; it < 4; it++) {
      let g = Infinity;
      centre.set(0, 0, 0);
      for (const p of palm) {
        q.copy(p).applyMatrix4(palmToSword).add(shift);
        centre.add(q);
        g = Math.min(g, gapLocal(q, true)); // the grip only: the tsuba and the cap are the slide's business
      }
      centre.divideScalar(palm.length).sub(tsubaLocal).projectOnPlane(profile.axis).normalize(); // handle → palm
      shift.addScaledVector(centre, PALM_CONTACT * toLocal - g);
    }
    return new Matrix4().makeTranslation(shift.x, shift.y, shift.z);
  };

  // Right hand on the scabbard mouth: captured from the model's own sheathed hold.
  const rHand = s.bones.rHand;
  const gripScabbard = scabbard.matrixWorld.clone().invert().multiply(rHand.matrixWorld);

  // Everything above is measured on the model's own hold. Now re-seat the sword in the left palm the way a
  // katana is held: the model has the edge facing into the palm and the handle square across it, which leaves
  // no way to point the blade forward with the edge down short of the forearm coming from his right. In a real
  // grip the fingers wrap the edge side (the edge faces where the fingers point) and the handle runs diagonally
  // from the root of the index finger to the heel of the hand. The blade still leaves on the thumb side.
  // The model also holds near the pommel; a left-hander's leading hand sits just behind the guard, so the
  // sword slides through the fist until it does (the right hand then takes the handle below it).
  const lHand = s.bones.lHand;
  const palmFromSword = sword.matrix; // sword in palm space
  const fingers = lHand.children.filter((c) => /Digit[2-5]1_/.test(c.name));
  if (fingers.length !== 4) throw new Error(`expected 4 finger roots on ${lHand.name}, found ${fingers.length}`);
  const knuckles = fingers.reduce((m, c) => m.add(c.position), new Vector3()).divideScalar(4);
  const handle = towardTip.clone().transformDirection(palmFromSword); // thumb side
  const handlePoint = guardLocal.clone().applyMatrix4(palmFromSword);
  const pivot = handlePoint.clone().addScaledVector(handle, knuckles.clone().sub(handlePoint).dot(handle));
  const fingerDir = knuckles.clone().projectOnPlane(handle).normalize(); // wrist → knuckles, across the handle
  const a = ((opts.gripDiagonalDeg ?? GRIP_DIAGONAL_DEG) * Math.PI) / 180;
  const bladeNew = fingerDir.clone().multiplyScalar(Math.sin(a)).addScaledVector(handle, Math.cos(a));
  const edgeNew = fingerDir.clone().multiplyScalar(Math.cos(a)).addScaledVector(handle, -Math.sin(a));
  const edgeOld = edgeLocal.clone().transformDirection(palmFromSword).projectOnPlane(handle).normalize();
  const basis = (b: Vector3, e: Vector3) => new Matrix4().makeBasis(b, e, new Vector3().crossVectors(b, e));
  const reseat = basis(bladeNew, edgeNew).multiply(basis(handle, edgeOld).transpose());
  const fistInSword = knuckles.clone().applyMatrix4(palmFromSword.clone().invert());
  const slide = guardLocal.clone().sub(fistInSword).dot(towardTip) - LEFT_FIST_BEHIND_GUARD * toLocal;
  const seatGrip = new Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(reseat)
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
    .multiply(ownGrip)
    .multiply(new Matrix4().makeTranslation(-towardTip.x * slide, -towardTip.y * slide, -towardTip.z * slide));
  // The turn keeps the handle at the depth of the model's own hold; seat it on the palm instead, so the fingers
  // have a handle to close round rather than one running through their roots.
  {
    const lPalm = palmPoints(lHand);
    const inSword = seatOnPalm(lPalm, seatGrip.clone().invert()); // sword-space correction of the palm…
    seatGrip.multiply(inSword.invert()); // …is the sword moving the other way, in its own space
  }
  // The fist's middle is no measure of where its fingers reach: closed round the handle on the diagonal, the
  // index finger and thumb run on toward the tsuba. Close them as the rig will, then slide the hand along the
  // handle until its nearest vertex is GUARD_CLEARANCE behind the tsuba's back face: right up behind the tsuba,
  // as the top hand holds a katana, and not on it.
  const bodyMeshes = s.meshes.filter((m) => m !== s.swordMesh && m !== s.scabbardMesh);
  /** Every skinned vertex of a hand: palm and fingers (mostly skinned to the hand or a bone below it). */
  const handVerts = (hand: Bone): [SkinnedMesh, number][] => {
    const verts: [SkinnedMesh, number][] = [];
    for (const m of bodyMeshes) {
      if (!m.skeleton.bones.includes(hand)) continue;
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        for (let b: Bone | null = dominantBone(m, i); b; b = (b.parent as Bone)?.isBone ? (b.parent as Bone) : null) {
          if (b === hand) {
            verts.push([m, i]);
            break;
          }
        }
      }
    }
    return verts;
  };
  /** A hand's finger bones and their authored rotations, to put them back after a trial closing. */
  const fingerPose = (hand: Bone) => {
    const bones: Bone[] = [];
    hand.traverse((o) => o !== hand && (o as Bone).isBone && bones.push(o as Bone));
    const authored = bones.map((b) => b.quaternion.clone());
    return () => {
      bones.forEach((b, k) => b.quaternion.copy(authored[k]));
      hand.updateMatrixWorld(true);
    };
  };
  {
    const fingers = createFingers(lHand, bodyMeshes);
    const verts = handVerts(lHand);
    const restore = fingerPose(lHand);
    const v = new Vector3();
    for (let it = 0; it < 5; it++) {
      seatGrip.decompose(sword.position, sword.quaternion, sword.scale);
      s.root.updateMatrixWorld(true);
      const inv = sword.matrixWorld.clone().invert();
      fingers.wrap((w) => gapLocal(v.copy(w).applyMatrix4(inv)) / toLocal, 1);
      let reach = Infinity;
      for (const [m, i] of verts) {
        m.getVertexPosition(i, v);
        m.localToWorld(v);
        reach = Math.min(reach, v.applyMatrix4(inv).sub(tsubaLocal).dot(profile.axis));
      }
      restore();
      const short = profile.guardBack + GUARD_CLEARANCE * toLocal - reach;
      if (Math.abs(short) <= 0.0005 * toLocal) break;
      seatGrip.multiply(new Matrix4().makeTranslation(-profile.axis.x * short, -profile.axis.y * short, -profile.axis.z * short));
    }
  }
  seatGrip.decompose(sword.position, sword.quaternion, sword.scale);
  s.root.updateMatrixWorld(true);
  const own = { p: new Vector3(), q: new Quaternion(), s: new Vector3() };
  const seat = { p: new Vector3(), q: new Quaternion(), s: new Vector3() };
  ownGrip.decompose(own.p, own.q, own.s);
  seatGrip.decompose(seat.p, seat.q, seat.s);
  // Right hand on the handle: the mirror image of the left hand's grip across the blade's spine-edge plane
  // (both thumbs toward the tip, both palms over the spine), slid down to the end of the handle. A reflection
  // turns a left palm frame into a right one once the rig's own palm mirroring (local Z flipped) is applied.
  const shiftLocal = -(profile.capStart / toLocal - RIGHT_FIST_BEFORE_CAP - LEFT_FIST_BEHIND_GUARD) * toLocal;
  const side = new Vector3().crossVectors(towardTip, edgeLocal).normalize();
  const reflect = new Matrix4().set(
    1 - 2 * side.x * side.x, -2 * side.x * side.y, -2 * side.x * side.z, 0,
    -2 * side.y * side.x, 1 - 2 * side.y * side.y, -2 * side.y * side.z, 0,
    -2 * side.z * side.x, -2 * side.z * side.y, 1 - 2 * side.z * side.z, 0,
    0, 0, 0, 1,
  );
  const aboutHandle = new Matrix4()
    .makeTranslation(guardLocal.x, guardLocal.y, guardLocal.z)
    .multiply(reflect)
    .multiply(new Matrix4().makeTranslation(-guardLocal.x, -guardLocal.y, -guardLocal.z));
  const gripHandle = new Matrix4()
    .makeTranslation(towardTip.x * shiftLocal, towardTip.y * shiftLocal, towardTip.z * shiftLocal)
    .multiply(aboutHandle)
    .multiply(sword.matrixWorld.clone().invert().multiply(s.bones.lHand.matrixWorld))
    .multiply(new Matrix4().makeScale(1, 1, -1));
  // The right palm is its own shape: seat the handle on it too. Then the hand ends at the pommel cap: with its
  // fingers closed round the handle as the rig will close them (the trial closing works in the hand as it stands,
  // the handle brought to it), it slides along the handle until its farthest vertex is GUARD_CLEARANCE short of
  // the cap; and the palm is seated again where it now lies.
  gripHandle.premultiply(seatOnPalm(palmPoints(s.bones.rHand), gripHandle));
  {
    const rHand = s.bones.rHand;
    const fingers = createFingers(rHand, bodyMeshes);
    const verts = handVerts(rHand);
    const restore = fingerPose(rHand);
    const palmInv = rHand.matrixWorld.clone().invert();
    const v = new Vector3();
    for (let it = 0; it < 5; it++) {
      const toSword = gripHandle.clone().multiply(palmInv);
      fingers.wrap((w) => gapLocal(v.copy(w).applyMatrix4(toSword)) / toLocal, 1);
      let reach = -Infinity;
      for (const [m, i] of verts) {
        m.getVertexPosition(i, v);
        m.localToWorld(v);
        reach = Math.max(reach, v.applyMatrix4(toSword).sub(tsubaLocal).dot(profile.axis));
      }
      restore();
      const over = reach - (profile.capStart - GUARD_CLEARANCE * toLocal);
      if (Math.abs(over) <= 0.0005 * toLocal) break;
      gripHandle.premultiply(new Matrix4().makeTranslation(-profile.axis.x * over, -profile.axis.y * over, -profile.axis.z * over));
    }
  }
  gripHandle.premultiply(seatOnPalm(palmPoints(s.bones.rHand), gripHandle));
  const localFrame = new Matrix4().makeBasis(towardTip, edgeLocal, new Vector3().crossVectors(towardTip, edgeLocal)).transpose();
  const mInvSword = new Matrix4();
  const vSurf = new Vector3();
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
    scabbardWorld(sayaPull, out) {
      s.root.updateMatrixWorld(true);
      out.copy(pelvis.matrixWorld).multiply(H);
      pA.copy(scabbardAxis).transformDirection(out).multiplyScalar(sayaPull);
      return out.premultiply(mT.makeTranslation(pA.x, pA.y, pA.z));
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
    apply(sayaPull) {
      props.placeScabbard(props.scabbardWorld(sayaPull, new Matrix4()));
    },
    edgeDirection(out) {
      return out.copy(edgeLocal).transformDirection(sword.matrixWorld);
    },
    setGrip(fencing) {
      const k = Math.min(1, Math.max(0, fencing));
      const t = k * k * (3 - 2 * k);
      sword.position.lerpVectors(own.p, seat.p, t);
      sword.quaternion.slerpQuaternions(own.q, seat.q, t);
      sword.scale.lerpVectors(own.s, seat.s, t);
      sword.updateMatrix();
    },
    tsubaWorld(out) {
      return out.copy(tsubaLocal).applyMatrix4(sword.matrixWorld);
    },
    handleRadius: profile.grip / toLocal,
    gripLength: profile.capStart / toLocal,
    guardBack: profile.guardBack / toLocal,
    handleSurface() {
      const inv = mInvSword.copy(sword.matrixWorld).invert().clone();
      return (world) => gapLocal(vSurf.copy(world).applyMatrix4(inv)) / toLocal;
    },
    pommelWorld(out) {
      return out.copy(swordEnds.high).applyMatrix4(sword.matrixWorld);
    },
    swordSegment(outBase, outTip) {
      outBase.copy(guardLocal).applyMatrix4(sword.matrixWorld);
      outTip.copy(tipLocal).applyMatrix4(sword.matrixWorld);
    },
  };
  return props;
}
