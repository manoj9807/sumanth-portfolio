import { expect, test } from '@playwright/test';
import { BONE_NAMES } from '../src/rig/bones';
import { BEATS } from '../src/timeline/beats';
import { blendPoses, filmPose, POSES, swordDirection, VIAS, type Pose, type PoseId } from '../src/rig/poses';

const a: Pose = {
  bones: { head: [10, 0, 0] },
  sword: { guard: [0, 1, 0], heading: -110, pitch: 0, roll: 0 },
  sayaPull: 0,
  yaw: 0,
  gripScabbard: 1,
  gripHandle: 0,
  grip: 0,
};
const b: Pose = {
  bones: { lHand: [0, 20, 0] },
  sword: { guard: [1, 1, 0], heading: 110, pitch: 20, roll: 40 },
  sayaPull: 0.2,
  yaw: 40,
  gripScabbard: 0,
  gripHandle: 1,
  grip: 1,
};

test('blends bones and numbers component-wise, missing bones count as zero', () => {
  expect(blendPoses(a, b, 0.5)).toEqual({
    bones: { head: [5, 0, 0], lHand: [0, 10, 0] },
    sword: { guard: [0.5, 1, 0], heading: 0, pitch: 10, roll: 20 },
    sayaPull: 0.1,
    yaw: 20,
    gripScabbard: 0.5,
    gripHandle: 0.5,
    grip: 0.5,
  });
});

test('clamps t into [0, 1]', () => {
  expect(blendPoses(a, b, -1)).toEqual(blendPoses(a, b, 0));
  expect(blendPoses(a, b, 9)).toEqual(blendPoses(a, b, 1));
});

test('every library pose is well-formed', () => {
  for (const p of Object.values(POSES)) {
    expect(p.sayaPull).toBeGreaterThanOrEqual(0);
    expect(p.sayaPull).toBeLessThanOrEqual(0.35);
    for (const v of [p.gripScabbard, p.gripHandle, p.grip]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(p.gripScabbard + p.gripHandle).toBeLessThanOrEqual(1);
    // Over the top (jodan) is pitch > 90, so a blend from the middle guard lifts the blade instead of swinging it round.
    expect(Math.abs(p.sword.pitch)).toBeLessThanOrEqual(135);
    expect(Math.hypot(p.sword.guard[0], p.sword.guard[2])).toBeLessThan(1.5);
    expect(p.sword.guard[1]).toBeGreaterThan(0.2);
    expect(p.sword.guard[1]).toBeLessThan(2.2);
    for (const k of Object.keys(p.bones)) expect(BONE_NAMES).toHaveProperty(k);
  }
});

test('prop and grip states the beats rely on', () => {
  // [gripScabbard, gripHandle, grip]: the right hand holds the scabbard mouth whenever it is off the handle.
  const hands = (p: Pose) => [p.gripScabbard, p.gripHandle, p.grip];
  for (const id of ['rest', 'halfDrawn', 'bow'] as const) expect(hands(POSES[id])).toEqual([1, 0, 0]);
  expect(hands(POSES.drawn)).toEqual([1, 0, 1]);
  const twoHands = ['guard', 'jodan', 'cutEnd', 'ready', 'slashWindup', 'slashMid', 'slashEnd'] as const;
  for (const id of twoHands) expect(hands(POSES[id])).toEqual([0, 1, 1]);
  // The scabbard rides where it does at rest, except that the right hand slides it back as the blade comes out.
  for (const id of ['rest', 'drawn', 'bow', ...twoHands] as const) expect(POSES[id].sayaPull).toBe(0);
  expect(POSES.halfDrawn.sayaPull).toBeGreaterThan(0);
});

test('half drawn slides the blade straight out along the sheathed line', () => {
  const r = POSES.rest.sword;
  const h = POSES.halfDrawn.sword;
  expect([h.heading, h.pitch, h.roll]).toEqual([r.heading, r.pitch, r.roll]);
  const d = swordDirection(r);
  // The guard moves against the guard → tip direction (out of the scabbard) and nowhere else.
  const out = h.guard.map((g, i) => r.guard[i] - g);
  const along = out.reduce((sum, x, i) => sum + x * d[i], 0);
  expect(along).toBeGreaterThan(0.2);
  out.forEach((x, i) => expect(x).toBeCloseTo(along * d[i], 3));
});

test('sword heading/pitch map to character-space directions', () => {
  const near = (v: number[], w: number[]) => v.forEach((x, i) => expect(x).toBeCloseTo(w[i], 6));
  near(swordDirection({ guard: [0, 1, 0], heading: 0, pitch: 0, roll: 0 }), [0, 0, 1]); // straight ahead
  near(swordDirection({ guard: [0, 1, 0], heading: 90, pitch: 0, roll: 0 }), [1, 0, 0]); // character's left
  near(swordDirection({ guard: [0, 1, 0], heading: -90, pitch: 0, roll: 0 }), [-1, 0, 0]); // character's right
  near(swordDirection({ guard: [0, 1, 0], heading: 0, pitch: 90, roll: 0 }), [0, 1, 0]); // straight up
});

test('a blended cut sweeps through the front, not the back', () => {
  const mid = blendPoses(a, b, 0.5);
  expect(swordDirection(mid.sword)[2]).toBeGreaterThan(0.9);
});

/** The same pose: a bone missing from one counts as zero in the other, as blending treats it. */
function expectSamePose(x: Pose, y: Pose) {
  const { bones: bx, ...rx } = x;
  const { bones: by, ...ry } = y;
  expect(rx).toEqual(ry);
  for (const k of new Set([...Object.keys(bx), ...Object.keys(by)]) as Set<keyof Pose['bones']>) {
    expect(bx[k] ?? [0, 0, 0]).toEqual(by[k] ?? [0, 0, 0]);
  }
}

test('a film transition without a control pose is the straight blend', () => {
  for (const t of [0, 0.3, 0.5, 1]) expect(filmPose('rest', 'halfDrawn', t)).toEqual(blendPoses(POSES.rest, POSES.halfDrawn, t));
});

test('a control pose bends the transition but keeps both ends: a quadratic Bézier through pose space', () => {
  const keys = Object.keys(VIAS);
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    const [from, to] = key.split('>') as [PoseId, PoseId];
    const v = VIAS[key]!;
    expectSamePose(filmPose(from, to, 0), POSES[from]);
    expectSamePose(filmPose(from, to, 1), POSES[to]);
    // Halfway: a quarter of each end and half the control pose.
    const mid = filmPose(from, to, 0.5);
    for (let i = 0; i < 3; i++) {
      expect(mid.sword.guard[i]).toBeCloseTo(0.25 * POSES[from].sword.guard[i] + 0.5 * v.sword.guard[i] + 0.25 * POSES[to].sword.guard[i], 9);
    }
    expect(mid.sword.pitch).toBeCloseTo(0.25 * POSES[from].sword.pitch + 0.5 * v.sword.pitch + 0.25 * POSES[to].sword.pitch, 9);
    // The hand and prop weights are not bent: the control pose sits halfway, so they move as in a straight blend.
    for (const k of ['sayaPull', 'yaw', 'gripScabbard', 'gripHandle', 'grip'] as const) {
      expect(v[k]).toBeCloseTo((POSES[from][k] + POSES[to][k]) / 2, 9);
    }
  }
});

test('every control pose belongs to a transition the film actually plays', () => {
  const played = new Set<string>();
  BEATS.forEach((beat, i) => {
    const chain = [i > 0 ? BEATS[i - 1].poses.at(-1)! : beat.poses[0], ...beat.poses];
    for (let k = 0; k + 1 < chain.length; k++) played.add(`${chain[k]}>${chain[k + 1]}`);
  });
  for (const key of Object.keys(VIAS)) expect(played, `${key} is never played`).toContain(key);
});
