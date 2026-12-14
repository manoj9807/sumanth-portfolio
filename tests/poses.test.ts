import { expect, test } from '@playwright/test';
import { BONE_NAMES } from '../src/rig/bones';
import { blendPoses, POSES, swordDirection, type Pose } from '../src/rig/poses';

const a: Pose = {
  bones: { head: [10, 0, 0] },
  sword: { guard: [0, 1, 0], heading: -110, pitch: 0, roll: 0 },
  draw: 0,
  scabbardToHip: 0,
  yaw: 0,
  gripScabbard: 1,
  gripHandle: 0,
};
const b: Pose = {
  bones: { lHand: [0, 20, 0] },
  sword: { guard: [1, 1, 0], heading: 110, pitch: 20, roll: 40 },
  draw: 1,
  scabbardToHip: 1,
  yaw: 40,
  gripScabbard: 0,
  gripHandle: 1,
};

test('blends bones and numbers component-wise, missing bones count as zero', () => {
  expect(blendPoses(a, b, 0.5)).toEqual({
    bones: { head: [5, 0, 0], lHand: [0, 10, 0] },
    sword: { guard: [0.5, 1, 0], heading: 0, pitch: 10, roll: 20 },
    draw: 0.5,
    scabbardToHip: 0.5,
    yaw: 20,
    gripScabbard: 0.5,
    gripHandle: 0.5,
  });
});

test('clamps t into [0, 1]', () => {
  expect(blendPoses(a, b, -1)).toEqual(blendPoses(a, b, 0));
  expect(blendPoses(a, b, 9)).toEqual(blendPoses(a, b, 1));
});

test('every library pose is well-formed', () => {
  for (const p of Object.values(POSES)) {
    for (const v of [p.draw, p.scabbardToHip, p.gripScabbard, p.gripHandle]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(p.gripScabbard + p.gripHandle).toBeLessThanOrEqual(1);
    expect(Math.abs(p.sword.pitch)).toBeLessThanOrEqual(90);
    expect(Math.hypot(p.sword.guard[0], p.sword.guard[2])).toBeLessThan(1.5);
    expect(p.sword.guard[1]).toBeGreaterThan(0.2);
    expect(p.sword.guard[1]).toBeLessThan(2.2);
    for (const k of Object.keys(p.bones)) expect(BONE_NAMES).toHaveProperty(k);
  }
});

test('prop and grip states the beats rely on', () => {
  const state = (p: Pose) => [p.draw, p.scabbardToHip, p.gripScabbard, p.gripHandle];
  expect(state(POSES.rest)).toEqual([0, 0, 1, 0]);
  expect(state(POSES.drawn)).toEqual([1, 0, 1, 0]);
  expect(state(POSES.tuck)).toEqual([1, 1, 1, 0]);
  expect(state(POSES.guard)).toEqual([1, 1, 0, 1]);
  expect(state(POSES.ready)).toEqual([1, 1, 0, 1]);
  expect(state(POSES.slashMid)).toEqual([1, 1, 0, 1]);
  expect(state(POSES.presheathe)).toEqual([1, 0, 1, 0]);
  expect(state(POSES.bow)).toEqual([0, 0, 1, 0]);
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
