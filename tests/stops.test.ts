import { expect, test } from '@playwright/test';
import { groveRise } from '../src/scene/bamboo';
import { BEATS } from '../src/timeline/beats';
import { SNAP_PULL, snapTarget, STOPS } from '../src/timeline/stops';
import { sampleTimeline } from '../src/timeline/timeline';

const at = (id: string) => STOPS.find((s) => s.id === id)!;

test('stops sit inside each panel\'s fully-open window and the grove is risen', () => {
  expect(STOPS.map((s) => s.id)).toEqual(['top', 'name', 'about', 'skills', 'grove', 'end']);
  for (const id of ['name', 'about', 'skills'] as const) {
    expect(sampleTimeline(at(id).p).panels[id]).toBe(1);
  }
  const bamboo = BEATS.find((b) => b.id === 'bamboo')!;
  const grove = at('grove').p;
  expect(groveRise('bamboo', (grove - bamboo.start) / (bamboo.end - bamboo.start))).toBe(1);
  expect(sampleTimeline(grove).bambooActive).toBe(true);
  expect(at('top').p).toBe(0);
  expect(at('end').p).toBe(1);
  for (let i = 1; i < STOPS.length; i++) expect(STOPS[i].p).toBeGreaterThan(STOPS[i - 1].p);
});

test('every stop carries a kanji and an English label', () => {
  expect(STOPS.map((s) => s.kanji)).toEqual(['始', '名', '志', '技', '竹', '礼']);
  expect(STOPS.map((s) => s.label)).toEqual(['Start', 'Name', 'About', 'Skills', 'Grove', 'Contact']);
});

test('snapTarget pulls only from nearby', () => {
  const ps = STOPS.map((s) => s.p);
  expect(snapTarget(STOPS[2].p + 0.02, ps, SNAP_PULL)).toBe(STOPS[2].p);
  expect(snapTarget(STOPS[2].p - 0.02, ps, SNAP_PULL)).toBe(STOPS[2].p);
  expect(snapTarget(STOPS[2].p + 0.05, ps, SNAP_PULL)).toBeNull();
  expect(snapTarget(STOPS[2].p, ps, SNAP_PULL)).toBeNull();
  expect(snapTarget(STOPS[2].p + 0.0003, ps, SNAP_PULL)).toBeNull();
});
