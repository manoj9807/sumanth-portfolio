import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import { ELBOW_IN, ELBOW_OUT, WRIST_COMFORT, elbowSwing, wristAnatomy, wristCost, type ArmState } from '../src/rig/anatomy';

// Character space: +X his left, +Y up, +Z forward. A left arm: shoulder at the origin, elbow hanging below it,
// forearm reaching forward. Its medial side (toward his body's midline) is -X; the right arm mirrors it.
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const DEG = Math.PI / 180;

/** A forearm pointing forward from an elbow below the shoulder, with the hand given by its three axes. */
function arm(side: 1 | -1, along: Vector3, palm: Vector3, thumb: Vector3): ArmState {
  return {
    side,
    shoulder: v(0, 0, 0),
    elbow: v(0, -0.28, 0),
    wrist: v(0, -0.28, 0.26),
    along: along.normalize(),
    palm: palm.normalize(),
    thumb: thumb.normalize(),
  };
}

test('thumb up, palm toward the midline, hand in line with the forearm: neutral wrist, either arm', () => {
  // Left hand, palm facing his right (-X), fingers forward, thumb up.
  const l = wristAnatomy(arm(1, v(0, 0, 1), v(-1, 0, 0), v(0, 1, 0)));
  expect(l.pron).toBeCloseTo(0, 6);
  expect(l.flex).toBeCloseTo(0, 6);
  expect(l.ulnar).toBeCloseTo(0, 6);
  // Right hand: the mirror image.
  const r = wristAnatomy(arm(-1, v(0, 0, 1), v(1, 0, 0), v(0, 1, 0)));
  expect(r.pron).toBeCloseTo(0, 6);
  expect(r.flex).toBeCloseTo(0, 6);
  expect(r.ulnar).toBeCloseTo(0, 6);
});

test('palm down is pronation and palm up is supination, on both arms', () => {
  // Turning the palm to face the floor: thumb toward the midline.
  expect(wristAnatomy(arm(1, v(0, 0, 1), v(0, -1, 0), v(-1, 0, 0))).pron).toBeCloseTo(90, 6);
  expect(wristAnatomy(arm(-1, v(0, 0, 1), v(0, -1, 0), v(1, 0, 0))).pron).toBeCloseTo(90, 6);
  expect(wristAnatomy(arm(1, v(0, 0, 1), v(0, 1, 0), v(1, 0, 0))).pron).toBeCloseTo(-90, 6);
  expect(wristAnatomy(arm(-1, v(0, 0, 1), v(0, 1, 0), v(-1, 0, 0))).pron).toBeCloseTo(-90, 6);
});

test('bending the hand toward the palm is flexion, toward the little finger is ulnar deviation', () => {
  const a = 30 * DEG;
  // Left hand neutral (palm -X, thumb +Y): flexion tips the fingers toward -X.
  const flexed = wristAnatomy(arm(1, v(-Math.sin(a), 0, Math.cos(a)), v(-Math.cos(a), 0, -Math.sin(a)), v(0, 1, 0)));
  expect(flexed.flex).toBeCloseTo(30, 6);
  expect(flexed.ulnar).toBeCloseTo(0, 6);
  // Ulnar deviation tips the fingers away from the thumb: down.
  const ulnar = wristAnatomy(arm(1, v(0, -Math.sin(a), Math.cos(a)), v(-1, 0, 0), v(0, Math.cos(a), Math.sin(a))));
  expect(ulnar.ulnar).toBeCloseTo(30, 6);
  expect(ulnar.flex).toBeCloseTo(0, 6);
  // Bending back (extension) is negative flexion.
  const back = wristAnatomy(arm(1, v(Math.sin(a), 0, Math.cos(a)), v(-Math.cos(a), 0, Math.sin(a)), v(0, 1, 0)));
  expect(back.flex).toBeCloseTo(-30, 6);
});

test('pronation is read against the elbow hinge, not the world: it survives the whole arm turning', () => {
  // The same neutral arm, rolled 70° about the shoulder→wrist line (the elbow swings out): still neutral.
  const a = arm(1, v(0, 0, 1), v(-1, 0, 0), v(0, 1, 0));
  const axis = a.wrist.clone().sub(a.shoulder).normalize();
  for (const p of [a.elbow, a.wrist]) p.applyAxisAngle(axis, 70 * DEG);
  for (const d of [a.along, a.palm, a.thumb]) d.applyAxisAngle(axis, 70 * DEG);
  const an = wristAnatomy(a);
  expect(an.pron).toBeCloseTo(0, 6);
  expect(an.flex).toBeCloseTo(0, 6);
  expect(an.ulnar).toBeCloseTo(0, 6);
});

test('a straight arm still has a hinge: the natural pole stands in for the elbow', () => {
  const a: ArmState = {
    side: 1,
    shoulder: v(0, 0, 0),
    elbow: v(0, 0, 0.28),
    wrist: v(0, 0, 0.54),
    along: v(0, 0, 1),
    palm: v(-1, 0, 0),
    thumb: v(0, 1, 0),
  };
  // Elbow pointing straight down: its hinge runs across the body, so thumb up is neutral.
  const an = wristAnatomy(a, v(0, -1, 0));
  expect(Number.isFinite(an.pron)).toBe(true);
  expect(an.pron).toBeCloseTo(0, 6);
});

test('elbow swing: 0 at the natural pole, + out to the side, - in across the chest, mirrored per arm', () => {
  const pole = (side: 1 | -1) => v(0.6 * side, -0.5, -0.45);
  const shoulder = v(0, 0, 0);
  const wrist = v(0, -0.2, 0.4);
  const axis = wrist.clone().normalize();
  for (const side of [1, -1] as const) {
    const natural = pole(side).projectOnPlane(axis).normalize();
    const elbowAt = (deg: number) => natural.clone().applyAxisAngle(axis, deg * DEG * side).multiplyScalar(0.15).addScaledVector(axis, 0.2);
    expect(elbowSwing(shoulder, elbowAt(0), wrist, pole(side), side)).toBeCloseTo(0, 6);
    expect(elbowSwing(shoulder, elbowAt(60), wrist, pole(side), side)).toBeCloseTo(60, 6);
    expect(elbowSwing(shoulder, elbowAt(-30), wrist, pole(side), side)).toBeCloseTo(-30, 6);
    // "Out" moves the elbow away from the body's midline: +X for the left arm, -X for the right.
    expect(Math.sign(elbowAt(60).x - elbowAt(0).x)).toBe(side);
  }
  expect(ELBOW_IN).toBeGreaterThan(0);
  expect(ELBOW_OUT).toBeGreaterThan(ELBOW_IN);
});

test('wrist cost: least in the comfortable middle, climbing steeply past the comfortable range', () => {
  const at = (pron: number, flex: number, ulnar: number) => wristCost({ pron, flex, ulnar });
  const mid = at(15, 0, 10);
  expect(at(15, 30, 10)).toBeGreaterThan(mid);
  expect(at(15, 0, -5)).toBeGreaterThan(mid);
  // Past the comfortable range the cost per degree is several times what it is inside.
  const [lo, hi] = WRIST_COMFORT.flex;
  const inside = at(15, hi, 10) - at(15, hi - 10, 10);
  const outside = at(15, hi + 10, 10) - at(15, hi, 10);
  expect(outside).toBeGreaterThan(4 * inside);
  expect(at(15, lo - 10, 10) - at(15, lo, 10)).toBeGreaterThan(4 * (at(15, lo, 10) - at(15, lo + 10, 10)));
});
