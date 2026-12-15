/** Slow motion: the cut plays this many times slower than its real-time timing (trail, flash, shake and sparks too). */
export const INTRO_SLOW = 3;
/** The opening slash, in milliseconds: the line flares, the blade crosses, the cut glows, the black parts. */
export const INTRO_MS = {
  windup: 140 * INTRO_SLOW,
  sweep: 230 * INTRO_SLOW,
  hold: 190 * INTRO_SLOW,
  split: 520 * INTRO_SLOW,
} as const;
export const INTRO_TOTAL = INTRO_MS.windup + INTRO_MS.sweep + INTRO_MS.hold + INTRO_MS.split;

export type IntroPhase = 'windup' | 'sweep' | 'hold' | 'split' | 'done';

export interface IntroFrame {
  phase: IntroPhase;
  /** Where the blade's leading point is along the cut, 0 (left edge) to 1 (right edge). */
  head: number;
  /** Where its trail has faded to, always behind the head. */
  tail: number;
  /** The white flash of the impact, 1 at the moment the blade leaves the screen. */
  flash: number;
  /** Glow of the cut edges: bright at the impact, settling to the slit's steady SLIT_SEAM. */
  seam: number;
  /** How far the black has parted along the cut, 0 (whole) to 1 (the slit the eye looks out of). */
  open: number;
  /** Screen shake in CSS px. */
  shake: [number, number];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const IMPACT = INTRO_MS.windup + INTRO_MS.sweep;
const SPLIT = IMPACT + INTRO_MS.hold;
/** How long the trail lags the blade, and how long the shake and flash take to die. */
const TRAIL_LAG = 110 * INTRO_SLOW;
const SHAKE_MS = 300 * INTRO_SLOW;
const FLASH_MS = 220 * INTRO_SLOW;
const SHAKE_PX = 9;
/** The faint glow left on the slit's edges once the cut has settled. */
export const SLIT_SEAM = 0.4;

export function introFrame(ms: number): IntroFrame {
  const t = Math.max(0, ms);
  const phase: IntroPhase =
    t < INTRO_MS.windup ? 'windup' : t < IMPACT ? 'sweep' : t < SPLIT ? 'hold' : t < INTRO_TOTAL ? 'split' : 'done';
  const head = easeOut(clamp01((t - INTRO_MS.windup) / INTRO_MS.sweep));
  const tail = Math.min(head, easeOut(clamp01((t - INTRO_MS.windup - TRAIL_LAG) / INTRO_MS.sweep)));

  const since = t - IMPACT;
  const flash = since < 0 ? 0 : clamp01(1 - since / FLASH_MS) ** 2;
  let shake: [number, number] = [0, 0];
  if (since > 0 && since < SHAKE_MS) {
    const a = SHAKE_PX * (1 - since / SHAKE_MS) ** 2;
    // Mostly across the cut (vertical), a little along it; it shudders in slow motion too.
    const slow = since / INTRO_SLOW;
    shake = [a * 0.45 * Math.sin(slow * 0.11), a * Math.cos(slow * 0.083)];
  }

  const open = t >= INTRO_TOTAL ? 1 : easeInOut(clamp01((t - SPLIT) / INTRO_MS.split));
  const seam = since < 0 ? 0 : SLIT_SEAM + (1 - SLIT_SEAM) * (1 - open) * (0.6 + 0.4 * flash);
  return { phase, head, tail, flash, seam, open, shake };
}
