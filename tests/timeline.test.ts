import { expect, test } from '@playwright/test';
import { BEATS, type BeatId } from '../src/timeline/beats';
import { EYES_CAMERA, sampleTimeline } from '../src/timeline/timeline';

/** Samples beat `id` at local fraction t. */
function at(id: BeatId, t: number) {
  const b = BEATS.find((x) => x.id === id)!;
  return sampleTimeline(b.start + t * (b.end - b.start));
}

test('beats tile the whole scroll in order', () => {
  expect(BEATS[0].start).toBe(0);
  expect(BEATS.at(-1)!.end).toBe(1);
  BEATS.slice(1).forEach((b, i) => expect(b.start).toBe(BEATS[i].end));
  for (const b of BEATS) expect(sampleTimeline((b.start + b.end) / 2).beat).toBe(b.id);
});

test('the start is the eyes close-up with nothing shown', () => {
  const s0 = sampleTimeline(0);
  expect([s0.beat, s0.ink, s0.camera]).toEqual(['reveal', 0, EYES_CAMERA]);
  expect(Object.values(s0.panels).every((v) => v === 0)).toBe(true);
});

test('the world comes up out of black just behind the figure', () => {
  expect(sampleTimeline(0).night).toBe(0);
  expect(at('reveal', 0.25).night).toBe(0); // the eye alone, then the figure starts to emerge
  expect(at('reveal', 0.6).night).toBeGreaterThan(0);
  expect(at('reveal', 0.6).night).toBeLessThan(at('reveal', 0.6).ink);
  expect(sampleTimeline(0.5).night).toBe(1);
});

test('progress is clamped', () => {
  expect(sampleTimeline(-1)).toEqual(sampleTimeline(0));
  expect(sampleTimeline(2)).toEqual(sampleTimeline(1));
});

test('the end holds the bow with the outro shown', () => {
  const s1 = sampleTimeline(1);
  expect([s1.beat, s1.poseFrom, s1.poseTo, s1.poseT, s1.panels.outro]).toEqual(['bow', 'bow', 'bow', 1, 1]);
});

test('each panel shows only in its beat', () => {
  expect(at('draw', 0.7).panels.name).toBe(1);
  expect(at('draw', 0.1).panels.name).toBe(0);
  expect(at('guard', 0.7).panels.name).toBe(0);
  expect(at('guard', 0.7).panels.about).toBe(1);
  expect(at('cut', 0.7).panels.skills).toBe(1);
});

test('multi-pose beats step through their poses, starting from the previous beat', () => {
  const step = (id: Parameters<typeof at>[0], t: number) => [at(id, t).poseFrom, at(id, t).poseTo];
  // Draw: the blade slides out along the scabbard, then rises.
  expect(step('draw', 0.15)).toEqual(['rest', 'halfDrawn']);
  expect(step('draw', 0.45)).toEqual(['halfDrawn', 'drawn']);
  expect(step('guard', 0.3)).toEqual(['drawn', 'guard']);
  // Cut: raised overhead, then down.
  expect(step('cut', 0.15)).toEqual(['guard', 'jodan']);
  expect(step('cut', 0.45)).toEqual(['jodan', 'cutEnd']);
  // Sheathe is the draw backwards, ending in the bow.
  expect(step('bow', 0.15)).toEqual(['ready', 'halfDrawn']);
  expect(step('bow', 0.45)).toEqual(['halfDrawn', 'bow']);
});

test('ink reveals during the reveal beat and stays', () => {
  expect(at('reveal', 1).ink).toBe(1);
  expect(at('cut', 0.5).ink).toBe(1);
});

test('bamboo is interactive only in its beat', () => {
  expect(at('bamboo', 0.5).bambooActive).toBe(true);
  expect(at('cut', 0.5).bambooActive).toBe(false);
  expect(at('bow', 0.5).bambooActive).toBe(false);
});

test('narrow screens widen every shot by 8°, and the grove gets its own framing', () => {
  const draw = BEATS.find((x) => x.id === 'draw')!;
  const p = draw.start + 0.8 * (draw.end - draw.start);
  expect(sampleTimeline(p, true).camera.fov).toBe(sampleTimeline(p).camera.fov + 8);
  // Desktop shots aim beside him to leave room for a side panel; phones have bottom sheets, so aim at him.
  const aim = sampleTimeline(p, true).camera.target;
  expect([aim[0], aim[2]]).toEqual([0, 0]);
  expect(aim[1]).toBe(sampleTimeline(p).camera.target[1]);
  expect(sampleTimeline(0, true).camera.fov).toBe(EYES_CAMERA.fov + 8);
  // The opening stays aimed at the eye, so it sits in the middle of the slit on a phone too.
  expect(sampleTimeline(0, true).camera.target).toEqual(EYES_CAMERA.target);
  const grove = BEATS.find((x) => x.id === 'bamboo')!;
  expect(grove.narrowCamera).toBeDefined();
  expect(sampleTimeline(grove.start + 0.8 * (grove.end - grove.start), true).camera).toEqual(grove.narrowCamera);
});
