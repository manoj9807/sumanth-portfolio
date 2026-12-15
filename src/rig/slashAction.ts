import type { PoseId } from './poses';

export interface SlashSample {
  from: PoseId;
  to: PoseId;
  t: number;
  /** How much the slash overrides the scroll pose. */
  weight: number;
  yawDeg: number;
  /** 0..1 along the lunge toward the target: there at impact, back by the end. */
  step: number;
  /** Seconds since the click. */
  elapsed: number;
}

export interface SlashAction {
  start(index: number, nowSec: number, yawDeg: number): boolean;
  sample(nowSec: number): SlashSample | null;
  onCut(cb: (index: number) => void): void;
  busy(nowSec: number): boolean;
}

/** Phase boundaries, seconds from the click. The blade crosses the stalk at IMPACT. */
export const SLASH = { windup: 0.25, impact: 0.31, strike: 0.37, hold: 0.62, end: 1.02 };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export function createSlashAction(): SlashAction {
  let startedAt: number | null = null;
  let index = -1;
  let yaw = 0;
  let cut = false;
  const listeners: ((i: number) => void)[] = [];
  const busy = (now: number) => startedAt !== null && now - startedAt < SLASH.end;

  return {
    busy,
    onCut: (cb) => void listeners.push(cb),
    start(i, now, yawDeg) {
      if (busy(now)) return false;
      startedAt = now;
      index = i;
      yaw = yawDeg;
      cut = false;
      return true;
    },
    sample(now) {
      if (startedAt === null) return null;
      const e = now - startedAt;
      // Deliver the cut before checking the end, so a frame gap past the whole strike still cuts.
      if (!cut && e >= SLASH.impact) {
        cut = true;
        for (const cb of listeners) cb(index);
      }
      if (e >= SLASH.end) {
        startedAt = null;
        return null;
      }
      const base = { yawDeg: yaw, elapsed: e, step: e < SLASH.hold ? smoothstep(0, SLASH.impact, e) : 1 - smoothstep(SLASH.hold, SLASH.end, e) };
      if (e < SLASH.windup) return { ...base, from: 'ready', to: 'slashWindup', t: smoothstep(0, SLASH.windup, e), weight: smoothstep(0, 0.12, e) };
      // The strike accelerates into impact, then carries through.
      if (e < SLASH.impact) return { ...base, from: 'slashWindup', to: 'slashMid', t: ((e - SLASH.windup) / (SLASH.impact - SLASH.windup)) ** 2, weight: 1 };
      if (e < SLASH.strike) return { ...base, from: 'slashMid', to: 'slashEnd', t: 1 - (1 - (e - SLASH.impact) / (SLASH.strike - SLASH.impact)) ** 2, weight: 1 };
      return { ...base, from: 'slashEnd', to: 'slashEnd', t: 1, weight: 1 - smoothstep(SLASH.hold, SLASH.end, e) };
    },
  };
}
