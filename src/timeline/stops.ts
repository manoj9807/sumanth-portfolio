import { BEATS, type BeatId } from './beats';

export type StopId = 'top' | 'name' | 'about' | 'skills' | 'grove' | 'end';

export interface Stop {
  id: StopId;
  /** Scroll progress (0..1) where this stop sits. */
  p: number;
  /** The chapter's mark on the progress bar. */
  kanji: string;
  /** English name, for the button's label and accessible name. */
  label: string;
}

/** A panel is fully open from 55 % to 92 % of its beat (timeline.ts); its stop is the middle of that window. */
const PANEL_OPEN_MID = (0.55 + 0.92) / 2;
/** The grove has fully risen by 40 % of its beat (groveRise); its stop waits a little longer. */
const GROVE_AT = 0.5;

function within(id: BeatId, t: number): number {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(`stops: no beat "${id}"`);
  return b.start + t * (b.end - b.start);
}

/** Where the page comes to rest: the top, each panel fully open, the risen grove, and the end. */
export const STOPS: Stop[] = [
  { id: 'top', p: 0, kanji: '始', label: 'Start' },
  { id: 'name', p: within('draw', PANEL_OPEN_MID), kanji: '名', label: 'Name' },
  { id: 'about', p: within('guard', PANEL_OPEN_MID), kanji: '志', label: 'About' },
  { id: 'skills', p: within('cut', PANEL_OPEN_MID), kanji: '技', label: 'Skills' },
  { id: 'grove', p: within('bamboo', GROVE_AT), kanji: '竹', label: 'Grove' },
  { id: 'end', p: 1, kanji: '礼', label: 'Contact' },
];

/** How near a stop (in progress) the page must come to rest to be pulled onto it. */
export const SNAP_PULL = 0.035;
/** Closer than this counts as already on the stop. */
const ON_STOP = 0.0005;

/** Within this of a stop, a gesture counts as having set out from that stop. */
const AT_STOP = 0.002;

/**
 * The nearest stop within `pull` of `p`, or null if there is none or the page is already on it. `from` is where
 * the visitor's gesture began: only stops in its direction of travel count (one passed on the way does), and never
 * the stop it set out from, so a notch or an arrow press away from a stop is not pulled back onto it.
 */
export function snapTarget(p: number, stops: number[], pull: number, from = p): number | null {
  const dir = Math.abs(p - from) <= ON_STOP ? 0 : Math.sign(p - from);
  let best: number | null = null;
  for (const s of stops) {
    if (Math.abs(s - p) > pull || Math.abs(s - from) <= AT_STOP) continue;
    if (dir !== 0 && (s - from) * dir <= 0) continue;
    if (best === null || Math.abs(s - p) < Math.abs(best - p)) best = s;
  }
  return best !== null && Math.abs(best - p) > ON_STOP ? best : null;
}
