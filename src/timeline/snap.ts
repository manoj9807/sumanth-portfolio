import { SNAP_PULL, snapTarget, STOPS } from './stops';

export interface SnapDeps {
  /** Where scroll, wheel, touch and key events arrive (the window). */
  target: EventTarget;
  progress(): number;
  /** Moves the page to progress `p`: a smooth glide, or an instant jump. */
  scrollToProgress(p: number, smooth: boolean): void;
  /** True while a snap must not happen: a card open, a slash playing, a pinned progress. */
  blocked(): boolean;
  reducedMotion: boolean;
  /** The target fires `scrollend`. Defaults to feature detection; without it a pause after the last scroll counts. */
  scrollEnd?: boolean;
  /** The pause that counts as rest when there is no `scrollend` (ms). */
  restMs?: number;
  stops?: number[];
}

/** Keys that scroll the page. Tab is not one: moving focus must never pull the page to a stop. */
const SCROLL_KEYS = new Set(['PageDown', 'PageUp', ' ', 'Spacebar', 'ArrowDown', 'ArrowUp', 'Home', 'End']);

/**
 * Soft snap: when the visitor's own scrolling comes to rest near a stop, glide the rest of the way. Programmatic
 * scrolls (tests, chapter jumps, the glide itself) carry no intent and never snap. Scrolling again mid-glide sets
 * intent afresh (the browser abandons a smooth scroll on new input), so the next rest decides again.
 */
export function createSnap(d: SnapDeps): { dispose(): void } {
  const stops = d.stops ?? STOPS.map((s) => s.p);
  const useScrollEnd = d.scrollEnd ?? 'onscrollend' in d.target;
  const restMs = d.restMs ?? 180;
  let intent = false;
  /** Where the visitor's current gesture began (progress). */
  let from = 0;
  /** A finger is on the screen: without scrollend, holding still must not count as rest. */
  let touching = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const rest = () => {
    timer = null;
    if (!intent || (touching && !useScrollEnd)) return;
    intent = false;
    if (d.blocked()) return;
    const to = snapTarget(d.progress(), stops, SNAP_PULL, from);
    if (to !== null) d.scrollToProgress(to, !d.reducedMotion);
  };
  const onIntent = () => {
    if (!intent) from = d.progress();
    intent = true;
  };
  const onKey = (e: Event) => {
    if (SCROLL_KEYS.has((e as KeyboardEvent).key)) onIntent();
  };
  const waitForRest = () => {
    if (useScrollEnd) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(rest, restMs);
  };
  const onTouchStart = () => {
    touching = true;
  };
  const onTouchEnd = () => {
    touching = false;
    waitForRest();
  };

  const listeners: [string, EventListener][] = [
    ['wheel', onIntent],
    ['touchstart', onTouchStart],
    ['touchmove', onIntent],
    ['touchend', onTouchEnd],
    ['touchcancel', onTouchEnd],
    ['keydown', onKey],
    ['scroll', waitForRest],
    ['scrollend', () => useScrollEnd && rest()],
  ];
  for (const [type, fn] of listeners) d.target.addEventListener(type, fn, { passive: true });
  return {
    dispose() {
      for (const [type, fn] of listeners) d.target.removeEventListener(type, fn);
      if (timer !== null) clearTimeout(timer);
    },
  };
}
