/**
 * The site's electricity, shared by the slit's crackling edges (2D, screen pixels) and the lightning in the sky
 * (the same 2D shape laid on a plane in the world), so both read as one storm. Pure: no DOM, no WebGL.
 */
export type Vec2 = [number, number];

/** A small deterministic random source (mulberry32): values in [0, 1). */
export function seeded(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BoltOptions {
  /** Levels of midpoint displacement: the path has 2^depth segments. */
  depth: number;
  /** Largest sideways kick as a share of a segment's length; the whole path stays within sway × length of the line. */
  sway: number;
  /** At most this many forks split off the main path. */
  branches: number;
}

export interface BoltPath {
  main: Vec2[];
  forks: Vec2[][];
}

function displace(rand: () => number, from: Vec2, to: Vec2, depth: number, sway: number): Vec2[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  let pts: Vec2[] = [from, to];
  for (let level = 0; level < depth; level++) {
    // Nominal segment length at this level; kicks halve each level, so their sum stays under sway × length.
    const kick = sway * (length / 2 ** level) * 0.5;
    const next: Vec2[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const d = Math.hypot(dx, dy) || 1;
      const off = (rand() * 2 - 1) * kick;
      next.push([(a[0] + b[0]) / 2 - (dy / d) * off, (a[1] + b[1]) / 2 + (dx / d) * off], b);
    }
    pts = next;
  }
  pts[0] = from;
  pts[pts.length - 1] = to;
  return pts;
}

/** A jagged bolt from `from` to `to` by midpoint displacement, with a few forks splitting off its path. */
export function bolt(rand: () => number, from: Vec2, to: Vec2, o: BoltOptions): BoltPath {
  const main = displace(rand, [from[0], from[1]], [to[0], to[1]], o.depth, o.sway);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const forks: Vec2[][] = [];
  const count = Math.floor(rand() * (o.branches + 1));
  for (let f = 0; f < count; f++) {
    const at = Math.floor(main.length * (0.2 + rand() * 0.55));
    const start = main[at];
    const ahead = main[Math.min(main.length - 1, at + 1)];
    const heading = Math.atan2(ahead[1] - start[1], ahead[0] - start[0]) + (rand() < 0.5 ? -1 : 1) * (0.3 + rand() * 0.45);
    const reach = length * (0.2 + rand() * 0.25);
    const end: Vec2 = [start[0] + Math.cos(heading) * reach, start[1] + Math.sin(heading) * reach];
    forks.push(displace(rand, start, end, Math.max(1, o.depth - 2), o.sway));
  }
  return { main, forks };
}

/** White-violet core, violet glow (sRGB): the electricity's one palette. */
export const ELECTRIC = { core: '#f4eeff', glow: '#9a6cff' } as const;

/** A strike lasts this long, from first light to dark. */
export const STRIKE_MS = 480;

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Brightness of a strike over time, 0..1: flares to full in 80 ms, dips, flickers once more (dimmer), then fades.
 * Two flickers at most, well under the three-per-second limit for flashing content.
 */
export function strikeEnvelope(ms: number): number {
  if (ms < 0 || ms >= STRIKE_MS) return 0;
  if (ms <= 80) return smooth(ms / 80);
  if (ms <= 130) return lerp(1, 0.25, smooth((ms - 80) / 50));
  if (ms <= 180) return lerp(0.25, 0.7, smooth((ms - 130) / 50));
  const u = (ms - 180) / (STRIKE_MS - 180);
  return 0.7 * (1 - u) * (1 - u);
}

export interface StrikeClock {
  /** Advances the wait; true when a strike is due now (at most once per call). Disabled: no strike, no wait. */
  tick(dtSec: number, enabled: boolean): boolean;
  /** Seconds left until the next strike. */
  next(): number;
}

/** Strikes come every 7–15 s at random. A long step (a tab left in the background) gives one strike, not a burst. */
export function createStrikeClock(rand: () => number): StrikeClock {
  const delay = () => 7 + rand() * 8;
  let wait = delay();
  return {
    tick(dt, enabled) {
      if (!enabled) return false;
      wait -= dt;
      if (wait > 0) return false;
      wait = delay();
      return true;
    },
    next: () => wait,
  };
}
