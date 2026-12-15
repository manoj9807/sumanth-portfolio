import { expect, test } from '@playwright/test';
import { createSnap } from '../src/timeline/snap';
import { STOPS } from '../src/timeline/stops';

const SKILLS = STOPS[3].p;
const ABOUT = STOPS[2].p;

/** A page stand-in: a progress value the test moves, and the glides the controller asks for. */
function rig(o: { blocked?: boolean; reducedMotion?: boolean; scrollEnd?: boolean; restMs?: number } = {}) {
  const target = new EventTarget();
  const page = { p: SKILLS - 0.02, glides: [] as [number, boolean][] };
  const snap = createSnap({
    target,
    progress: () => page.p,
    scrollToProgress: (p, smooth) => page.glides.push([p, smooth]),
    blocked: () => o.blocked ?? false,
    reducedMotion: o.reducedMotion ?? false,
    scrollEnd: o.scrollEnd ?? true,
    restMs: o.restMs,
  });
  const fire = (type: string, extra: Record<string, unknown> = {}) => target.dispatchEvent(Object.assign(new Event(type), extra));
  return { page, snap, fire };
}

test('a programmatic scroll coming to rest never snaps', () => {
  const { page, fire } = rig();
  fire('scroll');
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

test('the visitor wheeling to rest near a stop glides onto it, once', () => {
  const { page, fire } = rig();
  fire('wheel');
  fire('scroll');
  fire('scrollend');
  expect(page.glides).toEqual([[SKILLS, true]]);
  // The glide's own arrival is not the visitor's scrolling: no second glide.
  page.p = SKILLS;
  fire('scrollend');
  expect(page.glides).toHaveLength(1);
});

test('touch scrolling counts as the visitor\'s own', () => {
  const { page, fire } = rig();
  fire('touchmove');
  fire('scrollend');
  expect(page.glides).toEqual([[SKILLS, true]]);
});

test('Tab moving focus is not scrolling intent; paging keys are', () => {
  const { page, fire } = rig();
  fire('keydown', { key: 'Tab' });
  fire('scrollend');
  expect(page.glides).toEqual([]);
  for (const key of ['PageDown', 'PageUp', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
    page.glides.length = 0;
    fire('keydown', { key });
    fire('scrollend');
    expect(page.glides, key).toEqual([[SKILLS, true]]);
  }
});

test('nothing snaps while blocked (a card open, a slash playing, a pinned progress)', () => {
  const { page, fire } = rig({ blocked: true });
  fire('wheel');
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

test('far from every stop the page stays where the visitor left it', () => {
  const { page, fire } = rig();
  page.p = (ABOUT + SKILLS) / 2;
  fire('wheel');
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

test('under reduced motion the snap is an instant jump', () => {
  const { page, fire } = rig({ reducedMotion: true });
  fire('wheel');
  fire('scrollend');
  expect(page.glides).toEqual([[SKILLS, false]]);
});

test('scrolling again during a glide supersedes it; the next rest decides afresh', () => {
  const { page, fire } = rig();
  fire('wheel');
  fire('scrollend');
  expect(page.glides).toEqual([[SKILLS, true]]);
  // Mid-glide the visitor wheels back up and comes to rest near About.
  fire('wheel');
  page.p = ABOUT + 0.01;
  fire('scrollend');
  expect(page.glides).toEqual([
    [SKILLS, true],
    [ABOUT, true],
  ]);
});

test('without scrollend, a pause after the last scroll counts as rest', async () => {
  const { page, fire } = rig({ scrollEnd: false, restMs: 20 });
  fire('wheel');
  fire('scroll');
  await new Promise((r) => setTimeout(r, 5));
  fire('scroll');
  expect(page.glides).toEqual([]);
  await new Promise((r) => setTimeout(r, 60));
  expect(page.glides).toEqual([[SKILLS, true]]);
});

test('dispose stops listening', () => {
  const { page, snap, fire } = rig();
  snap.dispose();
  fire('wheel');
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

// Review finding: the snap must follow the visitor's direction, never pull them back to where they set out from.
test('leaving a stop by a notch or an arrow press never pulls you back to it', () => {
  const { page, fire } = rig();
  page.p = SKILLS;
  fire('wheel');
  page.p = SKILLS + 0.01;
  fire('scrollend');
  page.p = SKILLS;
  fire('keydown', { key: 'ArrowUp' });
  page.p = SKILLS - 0.004;
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

test('a few notches down from the top leave the slit opening, not snapped shut', () => {
  const { page, fire } = rig();
  page.p = 0;
  fire('wheel');
  page.p = 0.028;
  fire('scrollend');
  expect(page.glides).toEqual([]);
});

test('heading toward a stop glides onto it, from either side and after overshooting it', () => {
  const { page, fire } = rig();
  for (const [from, to] of [[SKILLS - 0.06, SKILLS - 0.02], [SKILLS - 0.06, SKILLS + 0.02], [SKILLS + 0.06, SKILLS + 0.02]]) {
    page.p = from;
    fire('wheel');
    page.p = to;
    fire('scrollend');
  }
  expect(page.glides).toEqual([[SKILLS, true], [SKILLS, true], [SKILLS, true]]);
});

test('without scrollend, a finger held still never starts a glide; lifting it does', async () => {
  const { page, fire } = rig({ scrollEnd: false, restMs: 20 });
  page.p = SKILLS - 0.06;
  fire('touchstart');
  fire('touchmove');
  page.p = SKILLS - 0.02;
  fire('scroll');
  await new Promise((r) => setTimeout(r, 60));
  expect(page.glides).toEqual([]);
  fire('touchend');
  await new Promise((r) => setTimeout(r, 60));
  expect(page.glides).toEqual([[SKILLS, true]]);
});
