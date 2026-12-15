import { expect, test } from '@playwright/test';
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  MeshBasicMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { createFingers, FINGER_CONTACT } from '../src/rig/fingers';

// A synthetic hand built like the model's (CAT bones, each phalanx along its bone's +X): a positive turn about
// local -Z curls a finger from +X toward -Y, the palm side.
const HINGE = new Vector3(0, 0, -1);
const LEN = [0.04, 0.028, 0.022];
const DEG = Math.PI / 180;
const turn = (axis: Vector3, deg: number) => new Quaternion().setFromAxisAngle(axis, deg * DEG);

/** A handle across the fingers: a cylinder along Z under them. */
const handle = (cx: number, cy: number, r: number) => (p: Vector3) => Math.hypot(p.x - cx, p.y - cy) - r;
/** Under the fingers, clear of the knuckles. */
const HANDLE = handle(0.095, -0.026, 0.018);
/** Seated in the palm, as the rig seats it: against the knuckle line, the finger roots already touching it. */
const SEATED = handle(0.085, -0.0258, 0.018);

function makeHand(opts: { spread?: boolean; offHinge?: boolean } = {}) {
  const scene = new Group();
  const hand = new Bone();
  hand.name = 'CATRigLArmPalm_t';
  scene.add(hand);
  const bones: Bone[] = [hand];
  const chains: Bone[][] = [];
  for (let d = 1; d <= 5; d++) {
    const chain: Bone[] = [];
    let parent = hand;
    for (let k = 1; k <= 3; k++) {
      const b = new Bone();
      b.name = `CATRigLArmDigit${d}${k}_t`;
      if (k === 1) b.position.set(d === 1 ? 0.02 : 0.08, 0, d === 1 ? 0.03 : (d - 3.5) * 0.02);
      else b.position.set(LEN[k - 2], 0, 0);
      parent.add(b);
      bones.push(b);
      chain.push(b);
      parent = b;
    }
    chains.push(chain);
  }
  scene.updateMatrixWorld(true);
  // Skin: rings of vertices along each phalanx, every one skinned wholly to its phalanx, in the straight bind pose.
  const pos: number[] = [];
  const idx: number[] = [];
  const wt: number[] = [];
  for (const chain of chains) {
    chain.forEach((b, k) => {
      for (let s = 0.05; s < 1; s += 0.1) {
        for (const [dy, dz] of [[-0.007, 0], [0.007, 0], [0, -0.007], [0, 0.007]]) {
          const p = new Vector3(LEN[k] * s, dy, dz).applyMatrix4(b.matrixWorld);
          pos.push(p.x, p.y, p.z);
          idx.push(bones.indexOf(b), 0, 0, 0);
          wt.push(1, 0, 0, 0);
        }
      }
    });
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute(wt, 4));
  const mesh = new SkinnedMesh(geo, new MeshBasicMaterial());
  scene.add(mesh);
  mesh.bind(new Skeleton(bones));
  // The authored hold: fingers curled about the hinge; the thumb's root turned about its own length.
  chains.forEach((chain, d) => {
    if (d === 0) {
      chain[0].quaternion.copy(turn(new Vector3(1, 0, 0), 25));
      chain[1].quaternion.copy(turn(HINGE, 15));
      chain[2].quaternion.copy(turn(HINGE, 15));
    } else {
      chain[0].quaternion.copy(turn(HINGE, 20));
      chain[1].quaternion.copy(turn(HINGE, 30));
      chain[2].quaternion.copy(turn(HINGE, 25));
    }
  });
  // The little finger's knuckle also spreads it sideways in the authored hold.
  if (opts.spread) chains[4][0].quaternion.copy(turn(new Vector3(0, 1, 0), 15).multiply(turn(HINGE, 20)));
  // A middle joint that turns about another axis: the rig would not be the one the solver understands.
  if (opts.offHinge) chains[1][1].quaternion.copy(turn(new Vector3(1, 0, 0), 30));
  scene.updateMatrixWorld(true);
  return { hand, mesh, chains };
}

/**
 * Gap of each phalanx's real skinned vertices to a surface, [digit][joint]: over all its vertices, and over its
 * outer half only (its pad: what lies on the handle when the finger wraps, rather than the root at the knuckle).
 */
function phalanxGaps(mesh: SkinnedMesh, chains: Bone[][], surface: (p: Vector3) => number) {
  mesh.parent!.updateMatrixWorld(true);
  const si = mesh.geometry.attributes.skinIndex;
  const bindPos = mesh.geometry.attributes.position;
  const v = new Vector3();
  const all: number[][] = [];
  const pad: number[][] = [];
  chains.forEach((chain) => {
    const a: number[] = [];
    const o: number[] = [];
    chain.forEach((b, k) => {
      const bi = mesh.skeleton.bones.indexOf(b);
      let g = Infinity;
      let gOuter = Infinity;
      for (let i = 0; i < si.count; i++) {
        if (si.getX(i) !== bi) continue;
        const along = v.fromBufferAttribute(bindPos, i).applyMatrix4(mesh.skeleton.boneInverses[bi]).x;
        mesh.getVertexPosition(i, v);
        const gi = surface(mesh.localToWorld(v));
        g = Math.min(g, gi);
        if (along > 0.5 * LEN[k]) gOuter = Math.min(gOuter, gi);
      }
      a.push(g);
      o.push(gOuter);
    });
    all.push(a);
    pad.push(o);
  });
  return { all, pad };
}

for (const [where, surface] of [['under the fingers', HANDLE], ['seated in the palm', SEATED]] as const) {
  test(`every finger closes round a handle ${where} until it touches, and none sinks into it`, () => {
    const { hand, mesh, chains } = makeHand();
    const fingers = createFingers(hand, [mesh]);
    fingers.wrap(surface, 1);
    const { all, pad } = phalanxGaps(mesh, chains, surface);
    for (const [d, digit] of all.entries()) {
      for (const g of digit) expect(g, `digit ${d + 1} sinks into the handle`).toBeGreaterThan(-0.002);
    }
    // Fingers (not the thumb, whose root here only rolls): every phalanx's pad lies on the handle, the tip's touching.
    for (const [d, digit] of pad.slice(1).entries()) {
      expect(digit[2], `finger ${d + 2}'s tip is off the handle`).toBeLessThan(FINGER_CONTACT + 0.001);
      for (const g of digit) expect(g, `a phalanx of finger ${d + 2} stands off the handle`).toBeLessThan(0.006);
    }
  });
}

test('only the curl changes: a knuckle keeps the sideways spread of the authored hold', () => {
  const { hand, mesh, chains } = makeHand({ spread: true });
  const knuckle = chains[4][0];
  const authored = knuckle.quaternion.clone();
  createFingers(hand, [mesh]).wrap(HANDLE, 1);
  const rel = authored.clone().invert().multiply(knuckle.quaternion);
  const angle = 2 * Math.acos(Math.min(1, Math.abs(rel.w)));
  expect(angle).toBeGreaterThan(10 * DEG);
  const axis = new Vector3(rel.x, rel.y, rel.z).normalize();
  expect(Math.abs(axis.dot(HINGE))).toBeGreaterThan(0.999);
});

test('weight blends from the authored hold: 0 leaves it, 0.5 is halfway to the closed grip', () => {
  const { hand, mesh, chains } = makeHand();
  const joints = chains.flat();
  const authored = joints.map((b) => b.quaternion.clone());
  const fingers = createFingers(hand, [mesh]);
  fingers.wrap(HANDLE, 0);
  joints.forEach((b, i) => expect(b.quaternion.angleTo(authored[i])).toBeLessThan(1e-6));
  fingers.wrap(HANDLE, 1);
  const closed = joints.map((b) => b.quaternion.clone());
  joints.forEach((b, i) => b.quaternion.copy(authored[i]));
  fingers.wrap(HANDLE, 0.5);
  joints.forEach((b, i) => {
    const half = authored[i].clone().slerp(closed[i], 0.5);
    expect(b.quaternion.angleTo(half)).toBeLessThan(1e-6);
  });
});

test('the same key reuses the last closing; a new key closes again', () => {
  const { hand, mesh, chains } = makeHand();
  const joints = chains.flat();
  const fingers = createFingers(hand, [mesh]);
  fingers.wrap(HANDLE, 1, [1, 2, 3]);
  const first = joints.map((b) => b.quaternion.clone());
  const thinner = handle(0.095, -0.026, 0.012);
  fingers.wrap(thinner, 1, [1, 2, 3]);
  joints.forEach((b, i) => expect(b.quaternion.angleTo(first[i])).toBeLessThan(1e-6));
  fingers.wrap(thinner, 1, [1, 2, 3.5]);
  const moved = joints.some((b, i) => b.quaternion.angleTo(first[i]) > 1 * DEG);
  expect(moved).toBe(true);
});

test('a rig whose finger joints do not share one hinge is refused, not guessed at', () => {
  const { hand, mesh } = makeHand({ offHinge: true });
  expect(() => createFingers(hand, [mesh])).toThrow(/off the hinge/);
});
