import { Vector3 } from 'three';

/**
 * How far an elbow may swing from its natural hang about the shoulder→hand line, degrees: out to the side (the
 * shoulder lifts the elbow away from the ribs) and in across the chest (only a little, before the upper arm would
 * have to roll past its range). The arm solver searches only inside these, so an elbow never flips.
 */
export const ELBOW_OUT = 100;
export const ELBOW_IN = 45;

type Range = readonly [number, number];
/** What a wrist and forearm can do at all, degrees: no pose may go past these. */
export const WRIST_LIMITS: { pron: Range; flex: Range; ulnar: Range } = {
  pron: [-80, 90], // supination (palm up) .. pronation (palm down)
  flex: [-60, 70], // bent back .. bent toward the palm
  ulnar: [-20, 40], // toward the thumb .. toward the little finger
};
/** Where they sit at ease, degrees: the solver keeps inside these when it can. A katana grip leans ulnar. */
export const WRIST_COMFORT: { pron: Range; flex: Range; ulnar: Range } = {
  pron: [-45, 75],
  flex: [-35, 45],
  ulnar: [-10, 30],
};
/** The middle of comfort the solver leans toward, degrees. */
const WRIST_REST = { pron: 15, flex: 0, ulnar: 10 };
/** Cost per radian away from rest (inside comfort), and the extra per radian past comfort. */
const WRIST_WEIGHT = { pron: 0.3, flex: 0.6, ulnar: 0.5 };
const PAST_COMFORT = 6;
const DEG = Math.PI / 180;

/** An arm as it stands: joint positions, and the hand's axes as unit vectors (all in one frame). */
export interface ArmState {
  /** +1 for the left arm, -1 for the right. */
  side: 1 | -1;
  shoulder: Vector3;
  elbow: Vector3;
  wrist: Vector3;
  /** Wrist → knuckles. */
  along: Vector3;
  /** The way the palm faces. */
  palm: Vector3;
  /** Toward the thumb, across the hand. */
  thumb: Vector3;
}

/** The wrist and forearm in anatomical terms, degrees. */
export interface WristAnatomy {
  /** Forearm roll from thumb-up against the elbow's hinge: + palm down (pronation), - palm up (supination). */
  pron: number;
  /** + the hand bent toward the palm, - bent back. */
  flex: number;
  /** + the hand bent toward the little finger, - toward the thumb. */
  ulnar: number;
}

/** Where the elbow points off the shoulder→wrist line (unit), the pole standing in for a straight arm. */
function elbowDirection(shoulder: Vector3, elbow: Vector3, wrist: Vector3, pole?: Vector3): Vector3 {
  const axis = wrist.clone().sub(shoulder).normalize();
  const e = elbow.clone().sub(shoulder).projectOnPlane(axis);
  if (e.lengthSq() < 1e-10) {
    if (!pole) throw new Error('straight arm: its hinge needs the natural pole');
    e.copy(pole).projectOnPlane(axis);
  }
  return e.normalize();
}

/**
 * Reads pronation, flexion and deviation off an arm. Pronation is measured against the elbow's hinge (its medial
 * side), not the world, so it is the forearm's own roll whichever way the whole arm points.
 */
export function wristAnatomy(a: ArmState, pole?: Vector3): WristAnatomy {
  const axis = a.wrist.clone().sub(a.shoulder).normalize();
  const fore = a.wrist.clone().sub(a.elbow).normalize();
  const e = elbowDirection(a.shoulder, a.elbow, a.wrist, pole);
  const medial = new Vector3().crossVectors(e, axis).multiplyScalar(a.side).projectOnPlane(fore).normalize();
  const palm = a.palm.clone().projectOnPlane(fore).normalize();
  const pron = a.side * Math.atan2(new Vector3().crossVectors(medial, palm).dot(fore), medial.dot(palm));
  const radial = new Vector3().crossVectors(fore, palm);
  if (radial.dot(a.thumb) < 0) radial.negate();
  const flex = Math.atan2(a.along.dot(palm), a.along.dot(fore));
  const ulnar = -Math.atan2(a.along.dot(radial), a.along.dot(fore));
  return { pron: pron / DEG, flex: flex / DEG, ulnar: ulnar / DEG };
}

/** The elbow's swing from its natural hang (pole) about the shoulder→wrist line, degrees: + out, - in. */
export function elbowSwing(shoulder: Vector3, elbow: Vector3, wrist: Vector3, pole: Vector3, side: 1 | -1): number {
  const axis = wrist.clone().sub(shoulder).normalize();
  const e = elbowDirection(shoulder, elbow, wrist, pole);
  const natural = pole.clone().projectOnPlane(axis).normalize();
  return (side * Math.atan2(new Vector3().crossVectors(natural, e).dot(axis), natural.dot(e))) / DEG;
}

const past = (x: number, [lo, hi]: Range) => Math.max(0, lo - x) + Math.max(0, x - hi);

/** How strained a wrist is: gentle inside its comfortable range, steep past it (radian-weighted). */
export function wristCost(w: WristAnatomy): number {
  let c = 0;
  for (const k of ['pron', 'flex', 'ulnar'] as const) {
    c += WRIST_WEIGHT[k] * Math.abs(w[k] - WRIST_REST[k]) * DEG + PAST_COMFORT * past(w[k], WRIST_COMFORT[k]) * DEG;
  }
  return c;
}
