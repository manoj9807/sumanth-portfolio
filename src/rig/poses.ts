import type { BoneKey } from './bones';

/** Degrees about character X, then Y, then Z (+X = the character's left, +Y up, +Z forward). */
export type Vec3Deg = readonly [number, number, number];

/**
 * Where the sword is, in character space (metres, degrees). Both arms follow it by IK.
 * The blade's direction is given as angles so blends sweep the way the numbers say
 * (heading -110 → 110 cuts through the front; a vector lerp would take the short way, behind him).
 */
export interface SwordSpec {
  /** Position of the guard (where the blade starts). */
  guard: readonly [number, number, number];
  /** Blade heading: 0 = straight ahead (+Z), +90 = the character's left (+X), -90 = his right. */
  heading: number;
  /** Blade pitch: + raises the tip, -90..90. */
  pitch: number;
  /**
   * Where the cutting edge faces, as a turn about the blade (right-hand rule): 0 = edge down
   * (leaning forward as the blade nears vertical); +90 = edge leading a right-to-left sweep.
   */
  roll: number;
}

/** Unit guard → tip direction in character space. */
export function swordDirection(spec: SwordSpec): [number, number, number] {
  const h = (spec.heading * Math.PI) / 180;
  const p = (spec.pitch * Math.PI) / 180;
  return [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
}

export interface Pose {
  bones: Partial<Record<BoneKey, Vec3Deg>>;
  sword: SwordSpec;
  /** 0 = sword sheathed, 1 = blade clear of the scabbard. */
  draw: number;
  /** 0 = scabbard on the blade line, 1 = tucked at the right hip (where it rides at rest). */
  scabbardToHip: number;
  /** Whole-figure turn in degrees. */
  yaw: number;
  /** Right hand's IK weight toward its grip on the scabbard mouth (0..1). */
  gripScabbard: number;
  /** Right hand's IK weight toward its grip on the sword handle (0..1; gripScabbard + gripHandle <= 1). */
  gripHandle: number;
}

export type PoseId =
  | 'rest'
  | 'drawn'
  | 'tuck'
  | 'guard'
  | 'cutEnd'
  | 'ready'
  | 'slashWindup'
  | 'slashMid'
  | 'slashEnd'
  | 'presheathe'
  | 'bow';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ZERO: Vec3Deg = [0, 0, 0];

export function blendPoses(a: Pose, b: Pose, t: number): Pose {
  const k = Math.min(1, Math.max(0, t));
  const bones: Partial<Record<BoneKey, Vec3Deg>> = {};
  const keys = new Set([...Object.keys(a.bones), ...Object.keys(b.bones)] as BoneKey[]);
  for (const key of keys) {
    const x = a.bones[key] ?? ZERO;
    const y = b.bones[key] ?? ZERO;
    bones[key] = [lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)];
  }
  const v3 = (x: readonly number[], y: readonly number[]) =>
    [lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)] as const;
  return {
    bones,
    sword: {
      guard: v3(a.sword.guard, b.sword.guard),
      heading: lerp(a.sword.heading, b.sword.heading, k),
      pitch: lerp(a.sword.pitch, b.sword.pitch, k),
      roll: lerp(a.sword.roll, b.sword.roll, k),
    },
    draw: lerp(a.draw, b.draw, k),
    scabbardToHip: lerp(a.scabbardToHip, b.scabbardToHip, k),
    yaw: lerp(a.yaw, b.yaw, k),
    gripScabbard: lerp(a.gripScabbard, b.gripScabbard, k),
    gripHandle: lerp(a.gripHandle, b.gripHandle, k),
  };
}

/** The model's own sheathed hold, measured in character space. */
const REST_SWORD: SwordSpec = { guard: [-0.208, 0.982, 0.16], heading: -137.9, pitch: -25.52, roll: -3.36 };

/** The move library. Angles are tuned by rendering each pose (scripts/shoot.mjs with ?pose=<id>). */
export const POSES: Record<PoseId, Pose> = {
  // The model's own sheathed two-hand hold: scabbard at the right hip, left hand on the handle.
  rest: { bones: {}, sword: REST_SWORD, draw: 0, scabbardToHip: 0, yaw: 0, gripScabbard: 1, gripHandle: 0 },
  // Blade fully out on a rising diagonal: left hand high to his left, scabbard held low behind him on the right.
  drawn: {
    bones: { chest: [0, 3, 0], lClavicle: [0, 6, 13.1], rClavicle: [0, -0.9, 0] },
    sword: { guard: [0.215, 1.574, 0.277], heading: -111.8, pitch: -25.3, roll: 53.4 },
    draw: 1, scabbardToHip: 0, yaw: 0, gripScabbard: 1, gripHandle: 0,
  },
  // Scabbard back into the belt at the right hip; the sword rests low and forward in the left hand.
  tuck: {
    bones: { chest: [0, -10, 0] },
    sword: { guard: [0.41, 1.1, 0.292], heading: 5, pitch: -36.2, roll: 28.9 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 1, gripHandle: 0,
  },
  // Two-handed middle guard: shoulders squared, tip at throat height, edge down.
  guard: {
    bones: { spine1: [0, 10, 0], spine2: [0, 11.2, 0], chest: [0, 11.8, 0], lClavicle: [0, 0.3, 0], rClavicle: [0, 1.4, 0] },
    sword: { guard: [0.004, 1.153, 0.462], heading: 0.3, pitch: 25.7, roll: 0 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Follow-through of a wide horizontal cut, finishing on his left, edge still leading.
  cutEnd: {
    bones: { spine2: [0, 15, 0], chest: [0, 32.8, 0], lClavicle: [0, -4.4, 0], rClavicle: [0, 5.1, 0] },
    sword: { guard: [0.241, 1.206, 0.174], heading: 101.2, pitch: -6.6, roll: 90 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Relaxed low guard.
  ready: {
    bones: { spine1: [0, 10, 0], spine2: [0, 11, 0], chest: [0, 14, 0], lClavicle: [0, -0.2, 0], rClavicle: [0, 1.7, 0] },
    sword: { guard: [-0.013, 1.046, 0.339], heading: 0, pitch: -30.2, roll: 0 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Horizontal cut at ~1.1 m: cocked on his right, edge forward. Heading sweeps -116.8 → -1.2 → 106 through the front.
  slashWindup: {
    bones: { spine2: [0, -13.4, 0], chest: [0, -12.1, 0], lClavicle: [0, 2.2, 0], rClavicle: [0, 1, 0] },
    sword: { guard: [-0.325, 1.26, 0.242], heading: -116.8, pitch: 0, roll: 90 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Impact: arms extended straight ahead, edge leading to his left.
  slashMid: {
    bones: { spine2: [0, 1.1, 0], chest: [0, 2.8, 0], lClavicle: [0, -0.3, 0], rClavicle: [0, 3.9, 0] },
    sword: { guard: [-0.011, 1.148, 0.361], heading: -1.2, pitch: -2.1, roll: 90 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Swept round to his left.
  slashEnd: {
    bones: { spine2: [0, 15.5, 0], chest: [0, 31, 0], lClavicle: [0, -2.5, 0], rClavicle: [0, 4.3, 0] },
    sword: { guard: [0.236, 1.194, 0.136], heading: 106, pitch: -3.5, roll: 90 },
    draw: 1, scabbardToHip: 1, yaw: 0, gripScabbard: 0, gripHandle: 1,
  },
  // Scabbard brought back onto the blade line, mouth just past the tip, ready to slide home.
  presheathe: {
    bones: { chest: [0, -16.1, 0], lClavicle: [0, 15.2, 11.1], rClavicle: [0, 3.4, 0] },
    sword: { guard: [0.275, 1.465, 0.21], heading: -121.8, pitch: -22.3, roll: -4.8 },
    draw: 1, scabbardToHip: 0, yaw: 0, gripScabbard: 1, gripHandle: 0,
  },
  // Sheathed, bowing ~30° from the spine.
  bow: {
    bones: { spine1: [10, 0, 0], spine2: [10, 0, 0], chest: [10, 0, 0], neck1: [5, 0, 0] },
    sword: { ...REST_SWORD, guard: [-0.208, 0.95, 0.2] },
    draw: 0, scabbardToHip: 0, yaw: 0, gripScabbard: 1, gripHandle: 0,
  },
};

export function isPoseId(v: string): v is PoseId {
  return Object.hasOwn(POSES, v);
}
