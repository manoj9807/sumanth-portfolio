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
  /** Blade pitch: + raises the tip. Past 90 the blade carries on over the top and slopes back (jodan); -135..135. */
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
  /**
   * The scabbard always rides in the belt at his right hip; this is how far (metres) the right hand has slid it
   * back through the belt along its own axis (saya-biki), which lets more of the blade out on the draw.
   */
  sayaPull: number;
  /** Whole-figure turn in degrees. */
  yaw: number;
  /** Right hand's IK weight toward its grip on the scabbard mouth (0..1). */
  gripScabbard: number;
  /** Right hand's IK weight toward its grip on the sword handle (0..1; gripScabbard + gripHandle <= 1). */
  gripHandle: number;
  /**
   * How the sword sits in the left palm: 0 = the model's own sheathed hold (handle square across the palm),
   * 1 = the fencing grip (edge toward the fingers, handle diagonal). The hand turns on the handle between them.
   */
  grip: number;
}

export type PoseId =
  | 'rest'
  | 'halfDrawn'
  | 'drawn'
  | 'guard'
  | 'jodan'
  | 'cutEnd'
  | 'ready'
  | 'slashWindup'
  | 'slashMid'
  | 'slashEnd'
  | 'bow';

// Exact at both ends, so a finished transition is exactly its key pose.
const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t;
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
    sayaPull: lerp(a.sayaPull, b.sayaPull, k),
    yaw: lerp(a.yaw, b.yaw, k),
    gripScabbard: lerp(a.gripScabbard, b.gripScabbard, k),
    gripHandle: lerp(a.gripHandle, b.gripHandle, k),
    grip: lerp(a.grip, b.grip, k),
  };
}

/** The model's own sheathed hold, measured in character space (guard = the tsuba). */
const REST_SWORD: SwordSpec = { guard: [-0.1419, 1.0291, 0.2332], heading: -137.9, pitch: -25.52, roll: -3.36 };

/** REST_SWORD with the blade slid `metres` straight out of the scabbard (the guard moves against the blade). */
function slidOut(metres: number): SwordSpec {
  const d = swordDirection(REST_SWORD);
  const g = REST_SWORD.guard;
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  return { ...REST_SWORD, guard: [r(g[0] - metres * d[0]), r(g[1] - metres * d[1]), r(g[2] - metres * d[2])] };
}

/** Both hands on the handle, scabbard in the belt, fencing grip. */
const TWO_HANDS = { sayaPull: 0, yaw: 0, gripScabbard: 0, gripHandle: 1, grip: 1 } as const;

/**
 * The move library. Sword placements come from a search for the straightest wrists (both under ~15° in most
 * poses) with full reach and a clear blade, inside bounds that keep each move what it says; then checked by
 * rendering (scripts/shoot.mjs with ?pose=<id>).
 */
export const POSES: Record<PoseId, Pose> = {
  // The model's own sheathed hold: left hand on the handle, right hand on the scabbard mouth.
  rest: { bones: {}, sword: REST_SWORD, sayaPull: 0, yaw: 0, gripScabbard: 1, gripHandle: 0, grip: 0 },
  // Half the blade out: slid straight along the scabbard as far as the left arm reaches, while the right hand
  // draws the scabbard back through the belt. From here the blade swings free (drawing) or slides home (sheathing).
  halfDrawn: {
    bones: { chest: [0, -8, 0] },
    sword: slidOut(0.35),
    sayaPull: 0.15, yaw: 0, gripScabbard: 1, gripHandle: 0, grip: 0,
  },
  // Drawn in the left hand, arm out to his left at shoulder height, blade rising up and away (clear of his face);
  // right hand still on the scabbard.
  drawn: {
    bones: { spine1: [0, 4.2, 0], spine2: [0, 4.8, 0], chest: [0, 4.8, 0], lClavicle: [0, 10.1, 19.6], rClavicle: [0, -1.9, 1.9] },
    sword: { guard: [0.706, 1.728, 0.22], heading: 15, pitch: 52.9, roll: 97 },
    sayaPull: 0, yaw: 0, gripScabbard: 1, gripHandle: 0, grip: 1,
  },
  // Chudan, the middle guard: hands out in front of the stomach, tip rising toward the throat, edge down.
  guard: {
    bones: { spine1: [0, -2.7, 0], spine2: [0, -3.1, 0], chest: [0, -3.1, 0], lClavicle: [0, -7.5, 15], rClavicle: [0, 25, 5.6] },
    sword: { guard: [-0.059, 1.127, 0.615], heading: 11.2, pitch: 21.9, roll: -8.1 },
    ...TWO_HANDS,
  },
  // Raised before the cut, as hasso: sword upright by his left shoulder, blade sloping back over it, edge
  // forward, the right arm across his chest and his face clear. (Over the head, this rig's long handle and arms
  // put an arm or the blade across his face.)
  jodan: {
    bones: { spine1: [0, 4, 0], spine2: [0, 4.6, 0], chest: [0, 4.6, 0], lClavicle: [0, -20.3, 3.2], rClavicle: [0, 25, 20] },
    sword: { guard: [0.241, 1.589, 0.298], heading: -60, pitch: 114.3, roll: -18.3 },
    ...TWO_HANDS,
  },
  // End of the downward cut: arms extended, blade level at the navel, edge down.
  cutEnd: {
    bones: { spine1: [0, -1.3, 0], spine2: [0, -1.5, 0], chest: [0, -1.5, 0], lClavicle: [0, -20.7, -1.8], rClavicle: [0, 23.2, -15.2] },
    sword: { guard: [-0.15, 1.081, 0.619], heading: 10.8, pitch: 11.9, roll: -20 },
    ...TWO_HANDS,
  },
  // Relaxed guard among the bamboo, tip still up.
  ready: {
    bones: { spine1: [0, -0.9, 0], spine2: [0, -1.1, 0], chest: [0, -1.1, 0], lClavicle: [0, 3.7, 19.1], rClavicle: [0, 25, -3.1] },
    sword: { guard: [0.034, 1.138, 0.625], heading: 25, pitch: 19.5, roll: -3.1 },
    ...TWO_HANDS,
  },
  // Horizontal cut at ~1.2 m: cocked on his right, edge forward. Heading sweeps -96 → -12 → 73 through the front.
  slashWindup: {
    bones: { spine1: [0, -14.1, 0], spine2: [0, -16.4, 0], chest: [0, -16.4, 0], lClavicle: [0, -18.9, 12], rClavicle: [0, 25, 1.4] },
    sword: { guard: [-0.671, 1.52, 0.191], heading: -105.6, pitch: 35, roll: 36.8 },
    ...TWO_HANDS,
  },
  // Impact: in front of him, edge leading to his left.
  slashMid: {
    bones: { spine1: [0, 1.3, 0], spine2: [0, 1.5, 0], chest: [0, 1.5, 0], lClavicle: [0, -24.4, 14.6], rClavicle: [0, 24.3, -7.9] },
    sword: { guard: [-0.026, 1.19, 0.684], heading: -5.5, pitch: 8.3, roll: 53.2 },
    ...TWO_HANDS,
  },
  // Swept round to his left.
  slashEnd: {
    bones: { spine1: [0, 24, 0], spine2: [0, 28, 0], chest: [0, 28, 0], lClavicle: [0, -25, -0.5], rClavicle: [0, 19.8, -0.3] },
    sword: { guard: [0.624, 1.344, 0.183], heading: 69.6, pitch: 21.1, roll: 84.8 },
    ...TWO_HANDS,
  },
  // Sheathed, bowing ~35° through the spine with the head going down with it (eyes to the floor); hands stay
  // where the sheathed sword holds them.
  bow: {
    bones: { spine1: [14, 0, 0], spine2: [12, 0, 0], chest: [8, 0, 0], neck1: [8, 0, 0], neck2: [6, 0, 0], head: [8, 0, 0] },
    sword: REST_SWORD,
    sayaPull: 0, yaw: 0, gripScabbard: 1, gripHandle: 0, grip: 0,
  },
};

export function isPoseId(v: string): v is PoseId {
  return Object.hasOwn(POSES, v);
}

/** A control pose for the film's `from`→`to` transition: halfway between them, with its own sword and bones. */
function via(from: PoseId, to: PoseId, own: Pick<Pose, 'sword' | 'bones'>): Pose {
  return { ...blendPoses(POSES[from], POSES[to], 0.5), ...own };
}

/**
 * Control poses that bend film transitions (key `from>to`) so the arms and handle stay out of him on the way: a
 * straight blend of the sword's placement drops the hands into his chest halfway through a lift or a cut, where
 * a real one carries them forward. The transition becomes a quadratic Bézier through pose space, from `from` to
 * `to` and pulled toward the control pose, which is never shown itself. Its hand and prop weights sit halfway,
 * so those move as in a straight blend.
 */
export const VIAS: Partial<Record<string, Pose>> = {
  'drawn>guard': via('drawn', 'guard', {
    sword: { guard: [0.143, 1.327, 0.444], heading: 44.1, pitch: 31.1, roll: 26.2 },
    bones: { spine1: [0, 1.9, 0], spine2: [0, 2.2, 0], chest: [0, 2.2, 0], lClavicle: [0, -9.4, 16.5], rClavicle: [0, 5.8, -6.1] },
  }),
  'guard>jodan': via('guard', 'jodan', blendPoses(POSES.guard, POSES.jodan, 0.5)),
  'jodan>cutEnd': via('jodan', 'cutEnd', blendPoses(POSES.jodan, POSES.cutEnd, 0.5)),
  'ready>halfDrawn': via('ready', 'halfDrawn', {
    sword: { guard: [-0.369, 1.44, 0.853], heading: -20.6, pitch: 52.5, roll: -14.2 },
    bones: { spine1: [0, 3.7, 0], spine2: [0, 4.3, 0], chest: [0, 4.3, 0], lClavicle: [0, -15.4, 2.2], rClavicle: [0, 19.1, -6.5] },
  }),
};

/** The pose the film shows `t` of the way from `from` to `to`: bent through the transition's control pose, if any. */
export function filmPose(from: PoseId, to: PoseId, t: number): Pose {
  const v = VIAS[`${from}>${to}`];
  if (!v) return blendPoses(POSES[from], POSES[to], t);
  return blendPoses(blendPoses(POSES[from], v, t), blendPoses(v, POSES[to], t), t);
}
